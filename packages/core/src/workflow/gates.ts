import { ACTIVE_STATUSES, type EntityTypeName } from "@vision/model";
import type { Db, Tx } from "../db/pool";
import { listEntities, listRelations } from "../store/read";
import type { StoredEntity, StoredRelation } from "../store/types";

/** Consistency gates (Project Model Spec 9), evaluated on the current model. */

export type GateSeverity = "blocking" | "acknowledgeable";

export interface GateViolation {
  gate: string;
  severity: GateSeverity;
  message: string;
  about: string[];
}

export interface GateResult {
  gate: string;
  /** False for gates whose entity types are not built yet: a stage that needs one cannot exit. */
  implemented: boolean;
  violations: GateViolation[];
}

export interface ModelView {
  entities: StoredEntity[];
  relations: StoredRelation[];
  ofType: (t: EntityTypeName) => StoredEntity[];
  outgoing: (key: string, linkType: string) => string[];
  incoming: (key: string, linkType: string) => string[];
}

export async function loadModelView(q: Db | Tx, projectId: string): Promise<ModelView> {
  const all = await listEntities(q, projectId);
  const entities = all.filter((e) => ACTIVE_STATUSES.includes(e.status));
  const activeKeys = new Set(entities.map((e) => e.key));
  const relations = (await listRelations(q, projectId)).filter((r) => activeKeys.has(r.from_key) && activeKeys.has(r.to_key));
  return {
    entities,
    relations,
    ofType: (t) => entities.filter((e) => e.type === t),
    outgoing: (key, lt) => relations.filter((r) => r.from_key === key && r.link_type === lt).map((r) => r.to_key),
    incoming: (key, lt) => relations.filter((r) => r.to_key === key && r.link_type === lt).map((r) => r.from_key),
  };
}

type Check = (m: ModelView) => Omit<GateViolation, "gate" | "severity">[];

interface GateDef {
  severity: GateSeverity;
  check: Check | null;
}

const GATES: Record<string, GateDef> = {
  /** Workflow Spec 3, Intake: the idea has at least 20 characters. (The English check is GENESIS's, D21.) */
  IDEA_MIN: {
    severity: "blocking",
    check: (m) => {
      const ideas = m.ofType("Idea");
      const latest = ideas.at(-1);
      if (!latest) return [{ message: "No idea has been submitted.", about: [] }];
      return (latest.payload.raw_text as string).trim().length < 20
        ? [{ message: "The idea needs at least 20 characters.", about: [latest.key] }]
        : [];
    },
  },
  /** Spec 5.1: ProjectContext.project_types has at least one entry once GENESIS has classified it (D27). */
  CTX_TYPES: {
    severity: "blocking",
    check: (m) => {
      const ctx = m.ofType("ProjectContext")[0];
      if (!ctx) return [{ message: "The project context is missing.", about: [] }];
      return (ctx.payload.project_types as unknown[]).length ? [] : [{ message: "The project has not been classified.", about: [ctx.key] }];
    },
  },
  G1: {
    severity: "blocking",
    check: (m) =>
      m.ofType("FunctionalRequirement")
        .filter((r) => (r.payload.priority === "must" || r.payload.priority === "should") && m.incoming(r.key, "implements").length === 0)
        .map((r) => ({ message: `${r.payload.priority === "must" ? "Must" : "Should"}-have requirement ${r.key} is implemented by no component.`, about: [r.key] })),
  },
  G2: {
    severity: "blocking",
    check: (m) =>
      m.ofType("Component")
        .filter((c) => !c.payload.is_external)
        .flatMap((c) => {
          const out: Omit<GateViolation, "gate" | "severity">[] = [];
          if (m.incoming(c.key, "ref:component").length === 0) out.push({ message: `Component ${c.key} has no responsibility.`, about: [c.key] });
          if (m.outgoing(c.key, "implements").length === 0) out.push({ message: `Component ${c.key} implements no requirement.`, about: [c.key] });
          return out;
        }),
  },
  G3: {
    severity: "acknowledgeable",
    check: (m) => {
      const cmps = m.ofType("Component");
      if (cmps.length <= 1) return [];
      return cmps
        .filter((c) => m.incoming(c.key, "ref:provider").length === 0 && m.outgoing(c.key, "consumes_interface").length === 0 && m.incoming(c.key, "ref:consumers").length === 0)
        .map((c) => ({ message: `Component ${c.key} neither provides nor uses an interface.`, about: [c.key] }));
    },
  },
  G4: {
    severity: "blocking",
    // Endpoints are references, so CORE already refuses missing ones; this catches endpoints retired later.
    check: (m) => {
      const active = new Set(m.entities.map((e) => e.key));
      return [...m.ofType("Dependency"), ...m.ofType("DataFlow")].flatMap((e) =>
        [e.payload.from, e.payload.to]
          .filter((k) => !active.has(String(k)))
          .map((k) => ({ message: `${e.key} points to ${k}, which is no longer in the model.`, about: [e.key] })),
      );
    },
  },
  /**
   * Roadmap order: if component A hard-depends on B, no work package covering B comes after one
   * covering A (by milestone sequence, then by `precedes` inside a milestone). A missing roadmap fails too.
   */
  // E16 (proposed, Project Model spec 14.6): a component may be built over several work packages.
  G5: {
    severity: "blocking",
    check: (m) => {
      const wps = m.ofType("WorkPackage");
      if (!wps.length) return [{ message: "There is no roadmap yet: no work packages.", about: [] }];
      const seq = new Map(m.ofType("Milestone").map((x) => [x.key, Number(x.payload.sequence)]));
      const pos = (wp: StoredEntity) => seq.get(String(wp.payload.milestone)) ?? Infinity;
      // Work packages reachable through `precedes` from a given one (it comes before them).
      const before = (from: string, to: string) => {
        const seen = new Set<string>();
        const stack = [from];
        while (stack.length) {
          const k = stack.pop()!;
          for (const n of m.outgoing(k, "precedes")) {
            if (n === to) return true;
            if (!seen.has(n)) seen.add(n), stack.push(n);
          }
        }
        return false;
      };
      const covering = (cmp: string) => wps.filter((w) => (w.payload.covers as string[]).includes(cmp));
      const out: Omit<GateViolation, "gate" | "severity">[] = [];
      // A component can be built over several work packages (built first, extended later). What it
      // needs must be started no later: by the same package, or by one that does not come after it.
      for (const d of m.ofType("Dependency")) {
        if (d.payload.strength !== "hard") continue;
        const needed = covering(String(d.payload.to));
        if (!needed.length) continue;
        for (const a of covering(String(d.payload.from))) {
          const after = (b: StoredEntity) => pos(b) > pos(a) || (pos(b) === pos(a) && before(a.key, b.key));
          if (needed.some((b) => b.key === a.key || !after(b))) continue;
          out.push({ message: `${d.payload.to}, which ${d.payload.from} needs, is first built in ${needed.map((b) => b.key).join(", ")}, after ${a.key}.`, about: [a.key, ...needed.map((b) => b.key), d.key] });
        }
      }
      return out;
    },
  },
  G6: {
    severity: "blocking",
    check: (m) =>
      m.ofType("Decision")
        .filter((d) => d.payload.status === "decided")
        .flatMap((d) => {
          const out: Omit<GateViolation, "gate" | "severity">[] = [];
          if (!d.payload.chosen) out.push({ message: `Decision ${d.key} is decided but has no chosen option.`, about: [d.key] });
          if (m.incoming(d.key, "ref:decision").filter((k) => k.startsWith("CRT-")).length === 0) out.push({ message: `Decision ${d.key} has no criteria.`, about: [d.key] });
          if (!d.payload.rationale) out.push({ message: `Decision ${d.key} has no rationale.`, about: [d.key] });
          return out;
        }),
  },
  G7: {
    severity: "blocking",
    check: (m) => {
      const byDecision = new Map<string, number[]>();
      for (const c of m.ofType("Criterion")) {
        const list = byDecision.get(String(c.payload.decision)) ?? [];
        list.push(typeof c.payload.weight === "number" ? c.payload.weight : NaN);
        byDecision.set(String(c.payload.decision), list);
      }
      return [...byDecision].flatMap(([dec, ws]) => {
        if (ws.some((w) => Number.isNaN(w))) return [{ message: `Decision ${dec} has criteria without a weight.`, about: [dec] }];
        const sum = ws.reduce((a, b) => a + b, 0);
        return Math.abs(sum - 1) > 0.01 ? [{ message: `The criterion weights of ${dec} add up to ${sum.toFixed(2)}, not 1.`, about: [dec] }] : [];
      });
    },
  },
  G8: {
    severity: "blocking",
    check: (m) =>
      m.ofType("Estimate").flatMap((e) => {
        const r = e.payload.range as { low: number; likely: number; high: number };
        const out: Omit<GateViolation, "gate" | "severity">[] = [];
        if (!(r.low <= r.likely && r.likely <= r.high)) out.push({ message: `${e.key} has a range that is not low ≤ likely ≤ high.`, about: [e.key] });
        if (e.provenance.assumption_refs.length === 0) out.push({ message: `${e.key} names no assumption it rests on.`, about: [e.key] });
        return out;
      }),
  },
  G9: {
    severity: "blocking",
    check: (m) =>
      m.entities
        .filter((e) => e.provenance.kind === "evidence" && e.provenance.excerpt_refs.length === 0)
        .map((e) => ({ message: `${e.key} is marked as evidence but cites no source excerpt.`, about: [e.key] })),
  },
  G10: {
    severity: "acknowledgeable",
    check: (m) =>
      [...m.ofType("FunctionalRequirement"), ...m.ofType("NonFunctionalRequirement")]
        .filter((r) => r.payload.priority === "must" && m.incoming(r.key, "verifies").length === 0)
        .map((r) => ({ message: `Must-have requirement ${r.key} is verified by no test.`, about: [r.key] })),
  },
  G11: {
    severity: "blocking",
    check: (m) =>
      m.ofType("Risk").flatMap((r) => {
        const p = r.payload as { likelihood: number | null; impact: number | null; score: number | null; mitigation: string | null };
        const out: Omit<GateViolation, "gate" | "severity">[] = [];
        const expected = p.likelihood !== null && p.impact !== null ? p.likelihood * p.impact : null;
        if (p.score !== expected) out.push({ message: `${r.key} has a score that is not likelihood × impact.`, about: [r.key] });
        if ((p.score ?? 0) >= 15 && !p.mitigation) out.push({ message: `${r.key} scores ${p.score} but has no mitigation.`, about: [r.key] });
        return out;
      }),
  },
  G12: {
    severity: "blocking",
    check: (m) => {
      const have = new Set(m.ofType("ResearchCoverage").map((c) => c.payload.category));
      return ["academic", "open_source", "commercial"]
        .filter((c) => !have.has(c))
        .map((c) => ({ message: `There is no research coverage record for ${c.replace("_", "-")} work.`, about: [] }));
    },
  },
  G13: {
    severity: "blocking",
    check: (m) =>
      m.ofType("Source")
        .filter((s) => (s.payload.source_type === "peer_reviewed" || s.payload.source_type === "preprint") && s.payload.resolution !== "resolved")
        .map((s) => ({ message: `${s.key} is cited as a paper but its citation was not resolved.`, about: [s.key] })),
  },
  G14: {
    severity: "blocking",
    check: (m) => {
      const out: Omit<GateViolation, "gate" | "severity">[] = [];
      const bySection = new Map(m.ofType("SectionNarrative").map((n) => [n.payload.section as number, n]));
      for (let s = 1; s <= 28; s++) {
        const n = bySection.get(s);
        if (!n) out.push({ message: `Section ${s} has no narrative.`, about: [] });
        else if (n.payload.not_applicable && !n.payload.na_justification) out.push({ message: `Section ${s} is N/A without a reason.`, about: [n.key] });
      }
      return out;
    },
  },
  G15: {
    severity: "blocking",
    check: (m) => {
      const active = new Set(m.entities.map((e) => e.key));
      return m.ofType("SectionNarrative").flatMap((n) =>
        (n.payload.mentions as string[])
          .filter((k) => !active.has(k))
          .map((k) => ({ message: `Section ${n.payload.section} mentions ${k}, which is not active.`, about: [n.key] })),
      );
    },
  },
  G16: {
    severity: "acknowledgeable",
    check: (m) =>
      m.ofType("NonFunctionalRequirement")
        .filter((r) => r.payload.priority === "must" && !r.payload.target)
        .map((r) => ({ message: `Must-have requirement ${r.key} has no measurable target.`, about: [r.key] })),
  },
  /**
   * ML pack. Metrics, model options and experiment plans are not built yet, so only datasets are
   * checked: each has a license, or an open question about it.
   */
  G17: {
    severity: "acknowledgeable",
    check: (m) => {
      const asked = new Set(m.ofType("OpenQuestion").flatMap((q) => q.payload.about as string[]));
      return m.ofType("Dataset")
        .filter((d) => !d.payload.license && !asked.has(d.key))
        .map((d) => ({ message: `Dataset ${d.key} has no known license.`, about: [d.key] }));
    },
  },
  G18: {
    severity: "blocking",
    check: (m) => m.entities.filter((e) => e.status === "stale").map((e) => ({ message: `${e.key} needs a refresh.`, about: [e.key] })),
  },
  G19: {
    severity: "blocking",
    check: (m) => {
      const n = m.ofType("FeasibilityVerdict").length;
      return n === 1 ? [] : [{ message: `There must be exactly one feasibility verdict; there are ${n}.`, about: [] }];
    },
  },
  G20: {
    severity: "acknowledgeable",
    check: (m) => [
      ...m.ofType("Feature")
        .filter((f) => m.incoming(f.key, "part_of").length === 0)
        .map((f) => ({ message: `Feature ${f.key} has no requirements.`, about: [f.key] })),
      ...m.ofType("FunctionalRequirement")
        .filter((r) => r.payload.priority === "must" && m.outgoing(r.key, "part_of").length === 0)
        .map((r) => ({ message: `Must-have requirement ${r.key} belongs to no feature.`, about: [r.key] })),
    ],
  },
  G21: {
    severity: "acknowledgeable",
    check: (m) => [
      ...m.ofType("SystemInput")
        .filter((i) => m.incoming(i.key, "ref:consumes").length === 0)
        .map((i) => ({ message: `Input ${i.key} is not used by any processing step.`, about: [i.key] })),
      ...m.ofType("SystemOutput")
        .filter((o) => m.incoming(o.key, "ref:produces").length === 0)
        .map((o) => ({ message: `Output ${o.key} is not produced by any processing step.`, about: [o.key] })),
    ],
  },
  G22: {
    severity: "acknowledgeable",
    check: (m) =>
      m.ofType("ConceptualBlock")
        .filter((b) => m.outgoing(b.key, "refined_into").length === 0)
        .map((b) => ({ message: `Conceptual block ${b.key} was not refined into any component.`, about: [b.key] })),
  },
};

export const GATE_IDS = Object.keys(GATES);

export function gateSeverity(gate: string): GateSeverity {
  const g = GATES[gate];
  if (!g) throw new Error(`unknown gate ${gate}`);
  return g.severity;
}

export function runGates(m: ModelView, gates: readonly string[]): GateResult[] {
  return gates.map((gate) => {
    const def = GATES[gate];
    if (!def) throw new Error(`unknown gate ${gate}`);
    if (!def.check) return { gate, implemented: false, violations: [] };
    return { gate, implemented: true, violations: def.check(m).map((v) => ({ ...v, gate, severity: def.severity })) };
  });
}
