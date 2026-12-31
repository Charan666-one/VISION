import type { HandlerRegistry, StoredEntity, TaskContext, TaskOutcome } from "@vision/core";
import {
  buildSlice,
  callStructured,
  componentLines,
  dataLines,
  describeRejection,
  fail,
  guarded,
  infrastructureLines,
  interfaceLines,
  narrativeOp,
  normalizeKeys,
  ok,
  projectContextBlock,
  submitInBatches,
  taskMeta,
  withProducedBy,
  type Op,
  type ProjectContextView,
  type Slice,
} from "@vision/engine-kit";
import type { ModelGateway } from "@vision/gateway";
import type { EntityTypeName } from "@vision/model";
import { NEXUS_VERSION, PROMPTS, SYSTEM } from "./prompts";
import { NarrativesOut, RelationsOut } from "./schemas";

/**
 * NEXUS in MapAndQuantify (Engine Contracts 8): dependencies and data flows between the parts
 * ATLAS designed, a deterministic cycle check over hard runtime dependencies (a cycle becomes an
 * open question; NEXUS never changes the architecture), then sections 16 and 17. The roadmap
 * (work packages, milestones, G5) belongs to Finalize and is not built yet.
 */

const OWN: readonly EntityTypeName[] = ["Dependency", "DataFlow"];
const READS: readonly EntityTypeName[] = [
  "ProjectContext", "UserPersona", "Component", "Responsibility", "Interface", "DataEntity", "DataStore", "InfrastructureElement",
  "TechnologyOption", "Decision", "Criterion", "OpenQuestion", "SectionNarrative", ...OWN,
];
/** Marks the questions the cycle check raises, so a re-run can withdraw them. */
export const CYCLE = "Dependency cycle:";

interface Env {
  gw: ModelGateway;
}

const call = <S extends Parameters<typeof callStructured>[1]["schema"]>(env: Env, ctx: TaskContext, tier: "R" | "F", name: string, schema: S, user: string, maxOut: number, version: string) =>
  callStructured(env.gw, { tier, schemaName: name, schema, system: SYSTEM, user, maxOutputTokens: maxOut, reasoningEffort: "low", meta: taskMeta(ctx, "NEXUS", version), signal: ctx.signal, onWait: ctx.extendDeadline });

const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
const keyOf = (k: string) => normalizeKeys(k.trim());
const known = (s: Slice, types: readonly EntityTypeName[]) => (k: string) => {
  const e = s.byKey.get(keyOf(k));
  return e && types.includes(e.type) ? e.key : null;
};

/**
 * Cycles among hard runtime dependencies between components (G4, acknowledgeable). Returns each
 * cycle once, as the list of components in order. Deterministic (Tarjan's strongly connected components).
 */
export function findCycles(edges: readonly { from: string; to: string }[]): string[][] {
  const graph = new Map<string, string[]>();
  for (const e of edges) {
    if (!graph.has(e.from)) graph.set(e.from, []);
    if (!graph.has(e.to)) graph.set(e.to, []);
    graph.get(e.from)!.push(e.to);
  }
  let index = 0;
  const idx = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const out: string[][] = [];
  const visit = (v: string) => {
    idx.set(v, index);
    low.set(v, index++);
    stack.push(v);
    onStack.add(v);
    for (const w of graph.get(v)!) {
      if (!idx.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!));
    }
    if (low.get(v) === idx.get(v)) {
      const comp: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      if (comp.length > 1) out.push(comp.reverse());
    }
  };
  for (const v of [...graph.keys()].sort()) if (!idx.has(v)) visit(v);
  return out;
}

async function relations(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  let s = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const ctxView = (s.ofType("ProjectContext")[0]?.payload ?? null) as ProjectContextView | null;
  const techs = s.ofType("TechnologyOption").map((t) => `[${t.key}] ${p(t).name} (${p(t).category}; an option under decision)`);
  const user = [
    projectContextBlock(ctxView),
    `Components:\n${componentLines(s).join("\n")}`,
    `Users: ${s.ofType("UserPersona").map((u) => `[${u.key}] ${p(u).name}`).join("; ") || "none"}`,
    `Interfaces:\n${interfaceLines(s, false).join("\n") || "none"}`,
    `Data:\n${dataLines(s).join("\n") || "none"}`,
    `Infrastructure:\n${infrastructureLines(s).join("\n") || "none"}`,
    `Technology options:\n${techs.join("\n") || "none"}`,
    PROMPTS.relations.task,
  ].join("\n\n");
  const r = await call(env, ctx, "R", "nexus_relations", RelationsOut, user, 2800, PROMPTS.relations.version);

  const isFrom = known(s, ["Component"]);
  const isTo = known(s, ["Component", "InfrastructureElement", "TechnologyOption"]);
  const isEnd = known(s, ["Component", "DataStore", "UserPersona"]);
  const isData = known(s, ["DataEntity"]);
  const ops: Op[] = s.entities
    .filter((e) => (OWN.includes(e.type) && e.creator === "NEXUS" && (e.status === "proposed" || e.status === "stale")) ||
      (e.type === "OpenQuestion" && e.creator === "NEXUS" && String(p(e).question).startsWith(CYCLE) && p(e).state === "open"))
    .map((e) => ({ op: "retire", id: e.key, to: "rejected", replacement: null, reason: "Replaced by a new relations run." }));
  const seen = new Set<string>();
  const deps: { from: string; to: string; kind: string; strength: string; ref: string }[] = [];
  let n = 1;
  for (const d of r.data.dependencies) {
    const from = isFrom(d.from);
    const to = isTo(d.to);
    const id = `${from}>${to}>${d.kind}`;
    if (!from || !to || from === to || seen.has(id)) continue;
    seen.add(id);
    const ref = `new:${n++}`;
    deps.push({ from, to, kind: d.kind, strength: d.strength, ref });
    ops.push({ op: "create", temp_ref: ref, type: "Dependency", payload: { from, to, kind: d.kind, strength: d.strength, rationale: d.rationale },
      provenance: { kind: "inference", excerpt_refs: [], assumption_refs: [], basis_note: "Derived by NEXUS from the interfaces, data stores and hosting ATLAS designed." },
      confidence: { level: "medium", justification: "Follows from the architecture as designed." } });
  }
  let flows = 0;
  let sensitive = 0;
  for (const f of r.data.flows) {
    const from = isEnd(f.from);
    const to = isEnd(f.to);
    if (!from || !to || from === to) continue;
    flows++;
    if (f.sensitive) sensitive++;
    ops.push({ op: "create", temp_ref: `new:${n++}`, type: "DataFlow",
      payload: { from, to, carries: [...new Set(f.carries.map(isData).filter((k): k is string => !!k))], description: f.description, trigger: f.trigger, frequency: f.frequency, sensitive: f.sensitive },
      provenance: { kind: "inference", excerpt_refs: [], assumption_refs: [], basis_note: "Derived by NEXUS from the interfaces and data design." },
      confidence: { level: "medium", justification: "Follows from the architecture as designed." } });
  }
  // Cycle check (deterministic). A cycle goes to the user as an open question; NEXUS does not fix the design.
  const hard = deps.filter((d) => d.strength === "hard" && d.kind === "runtime" && d.from.startsWith("CMP-") && d.to.startsWith("CMP-"));
  const cycles = findCycles(hard);
  const questions = cycles.map((c) => {
    const names = c.map((k) => `${k} ${p(s.byKey.get(k)!).name}`);
    const inCycle = hard.filter((d) => c.includes(d.from) && c.includes(d.to)).map((d) => d.ref);
    return { op: "create", temp_ref: `new:${n++}`, type: "OpenQuestion",
      payload: { question: `${CYCLE} ${names.join(" → ")} → ${c[0]} depend on each other at runtime. Which one should start without the others, or should two of them be merged?`.slice(0, 400), raised_by: `NEXUS ${NEXUS_VERSION}`, severity: "affects_section", about: [...c, ...inCycle].slice(0, 20), target_checkpoint: 3, state: "open", resolution: null, route: "checkpoint" },
      provenance: { kind: "derived", excerpt_refs: [], assumption_refs: [], basis_note: "Found by NEXUS's deterministic cycle check over hard runtime dependencies (G4)." },
      confidence: { level: "high", justification: "Computed from the dependency graph." } } satisfies Op;
  });
  const sub = await submitInBatches(withProducedBy(ctx, PROMPTS.relations.version, r.calls.at(-1)?.modelId), "NEXUS", [...ops, ...questions]);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  await ctx.progress(1, 2, `${deps.length} dependencies · ${flows} data flows${sensitive ? ` (${sensitive} sensitive)` : ""} · ${cycles.length ? `${cycles.length} cycle${cycles.length > 1 ? "s" : ""} raised` : "no cycles"}`);

  // Sections 16 and 17.
  s = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const depLines = s.ofType("Dependency").map((d) => `[${d.key}] ${p(d).from} → ${p(d).to} (${p(d).kind}, ${p(d).strength}): ${p(d).rationale}`);
  const flowLines = s.ofType("DataFlow").map((f) => `[${f.key}] ${p(f).from} → ${p(f).to} carries ${(p(f).carries as string[]).join(", ") || "unspecified data"}${p(f).sensitive ? " (sensitive)" : ""}: ${p(f).description}`);
  const cyc = s.ofType("OpenQuestion").filter((q) => String(p(q).question).startsWith(CYCLE)).map((q) => `[${q.key}] ${p(q).question}`);
  const nr = await call(env, ctx, "F", "nexus_narratives", NarrativesOut,
    `${projectContextBlock(ctxView)}\n\nComponents:\n${componentLines(s, false).join("\n")}\n\nDependencies:\n${depLines.join("\n") || "none"}\n\nData flows:\n${flowLines.join("\n") || "none"}\n\nCycles found: ${cyc.join("\n") || "none"}\n\n${PROMPTS.narratives.task}`,
    2600, PROMPTS.narratives.version);
  const keys = new Set(s.entities.map((e) => e.key));
  const nar: Op[] = [];
  let k = 1;
  for (const section of [16, 17]) {
    const sec = nr.data.sections.find((x) => x.section === section);
    if (!sec) continue;
    const payload = { section, text: normalizeKeys(sec.text), mentions: [...new Set(sec.mentions.map(keyOf))].filter((m) => keys.has(m)), not_applicable: false, na_justification: null, depth: "basic", gaps_note: null };
    nar.push(narrativeOp(s.ofType("SectionNarrative").find((x) => p(x).section === section), payload, `new:${k++}`, "Written from the dependencies and data flows NEXUS mapped."));
  }
  const sub2 = await submitInBatches(withProducedBy(ctx, PROMPTS.narratives.version, nr.calls.at(-1)?.modelId), "NEXUS", nar);
  if (!sub2.ok) return fail(describeRejection(sub2.result), false);
  await ctx.progress(2, 2, `sections ${nar.map((o) => (o.payload as { section: number }).section).join(", ") || "none"} written`);
  return ok;
}

export function nexusHandlers(gw: ModelGateway): HandlerRegistry {
  const env: Env = { gw };
  return { "NEXUS.relations": { version: NEXUS_VERSION, run: (ctx: TaskContext) => guarded(() => relations(env, ctx)) } };
}
