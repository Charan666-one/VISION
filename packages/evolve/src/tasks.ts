import type { HandlerRegistry, StoredEntity, TaskContext, TaskOutcome } from "@vision/core";
import {
  availableHours,
  buildSlice,
  callStructured,
  componentLines,
  dataLines,
  decisionLines,
  describeRejection,
  fail,
  guarded,
  infrastructureLines,
  interfaceLines,
  narrativeOp,
  normalizeKeys,
  ok,
  pert,
  projectContextBlock,
  submitInBatches,
  taskMeta,
  withProducedBy,
  type Op,
  type ProjectContextView,
  type Slice,
} from "@vision/engine-kit";
import type { ModelGateway } from "@vision/gateway";
import { REGISTRY, type EntityTypeName } from "@vision/model";
import { recommend } from "@vision/quantum";
import { EVOLVE_VERSION, PROMPTS, SYSTEM } from "./prompts";
import { EnhancementsOut, SummariesOut, VariantOut } from "./schemas";

/**
 * EVOLVE in the Evolve stage (Engine Contracts 10), and CORE's Impact Engine, which runs between
 * EVOLVE's two steps. EVOLVE proposes one alternative architecture and a short list of
 * enhancements; CORE computes each proposal's impact deterministically; EVOLVE then writes the
 * summaries and sections 24–25. Nothing here changes the current design: a variant's changes are
 * kept on the variant (E15) until the user adopts it and Merge applies them.
 */

type Range = { low: number; likely: number; high: number; unit?: string };

const READS: readonly EntityTypeName[] = [
  "ProjectContext", "UserPersona", "FunctionalRequirement", "NonFunctionalRequirement", "Component", "Responsibility", "Interface",
  "DataEntity", "DataStore", "InfrastructureElement", "TechnologyOption", "Decision", "Criterion", "Score", "Estimate", "Risk",
  "Dependency", "DataFlow", "ArchitectureVariant", "Enhancement", "ImpactReport", "SectionNarrative",
];

interface Env {
  gw: ModelGateway;
  today: () => Date;
}

const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
const keyOf = (k: string) => normalizeKeys(k.trim());
const known = (s: Slice, types: readonly EntityTypeName[]) => (k: string | null | undefined) => {
  if (!k) return null;
  const e = s.byKey.get(keyOf(k));
  return e && types.includes(e.type) ? e.key : null;
};
const call = <S extends Parameters<typeof callStructured>[1]["schema"]>(env: Env, ctx: TaskContext, tier: "R" | "F", name: string, schema: S, user: string, maxOut: number, version: string) =>
  callStructured(env.gw, { tier, schemaName: name, schema, system: SYSTEM, user, maxOutputTokens: maxOut, reasoningEffort: "low", meta: taskMeta(ctx, "EVOLVE", version), signal: ctx.signal, onWait: ctx.extendDeadline });
/** Three points sorted, so low ≤ likely ≤ high whatever order the model gave. */
const hoursRange = (a: number, b: number, c: number): Range => {
  const [low, likely, high] = [a, b, c].map((x) => Math.round(x)).sort((x, y) => x - y) as [number, number, number];
  return { low, likely, high, unit: "hours" };
};
const prov = (note: string) => ({
  provenance: { kind: "inference" as const, excerpt_refs: [], assumption_refs: [], basis_note: note },
  confidence: { level: "medium" as const, justification: note.slice(0, 300) },
});
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "alternative";

/** The project's effort against the time available, in one line (shared by both proposal calls). */
export function capacityLine(s: Slice, today: Date): { line: string; over: boolean } {
  const cx = s.ofType("ProjectContext")[0];
  const est = cx && s.ofType("Estimate").find((x) => p(x).subject === cx.key && p(x).quantity === "effort_hours");
  const er = est ? (p(est).range as Range) : null;
  const av = availableHours((cx?.payload ?? null) as never, today);
  if (!er) return { line: "Capacity: no whole-project effort estimate.", over: false };
  if (!av) return { line: `Capacity: expected effort ${pert(er)} h (range ${er.low}–${er.high} h); the time available is unknown.`, over: false };
  const over = er.low > av.high;
  return { line: `Capacity: expected effort ${pert(er)} h (range ${er.low}–${er.high} h) against ${av.low}–${av.high} h available${over ? ": the effort already exceeds the time available" : ""}.`, over };
}

/** Retires EVOLVE's earlier open proposals of a type, so a re-run replaces them. Decided ones stay. */
const replaced = (s: Slice, type: EntityTypeName): Op[] =>
  s.ofType(type).filter((e) => e.creator === "EVOLVE" && p(e).decision_state === "proposed")
    .map((e) => ({ op: "retire", id: e.key, to: "rejected", replacement: null, reason: "Replaced by a new Evolve run." }));

function designBlock(s: Slice, today: Date): string {
  const ctxView = (s.ofType("ProjectContext")[0]?.payload ?? null) as ProjectContextView | null;
  const reqs = [...s.ofType("FunctionalRequirement"), ...s.ofType("NonFunctionalRequirement")].map((r) => `[${r.key}] ${String(p(r).statement ?? p(r).title ?? "").slice(0, 160)}`);
  return [
    projectContextBlock(ctxView),
    capacityLine(s, today).line,
    `Requirements:\n${reqs.join("\n") || "none"}`,
    `Components:\n${componentLines(s, false).join("\n")}`,
    `Interfaces:\n${interfaceLines(s, false).join("\n") || "none"}`,
    `Data:\n${dataLines(s).join("\n") || "none"}`,
    `Infrastructure:\n${infrastructureLines(s).join("\n") || "none"}`,
    `Decisions (current choice, or the recommendation if none was chosen):\n${decisionLines(s).join("\n") || "none"}`,
  ].join("\n\n");
}

// ---------------------------------------------------------------- EVOLVE.alternative_architecture

async function alternativeArchitecture(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const s = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const open = s.ofType("Decision").filter((d) => (p(d).options as string[]).length > 1);
  const retire = replaced(s, "ArchitectureVariant");
  if (!open.length) {
    // Engine Contracts 10: a variant differs in at least one decision. With no second option anywhere there is none to offer.
    const sub = await submitInBatches(ctx, "EVOLVE", retire);
    if (!sub.ok) return fail(describeRejection(sub.result), false);
    await ctx.progress(1, 1, "no decision has a second option, so no alternative architecture was proposed");
    return ok;
  }
  const r = await call(env, ctx, "R", "evolve_variant", VariantOut, `${designBlock(s, env.today())}\n\n${PROMPTS.variant.task}`, 3000, PROMPTS.variant.version);
  if (!r.data.found || !r.data.name || !r.data.description) {
    const sub = await submitInBatches(ctx, "EVOLVE", retire);
    if (!sub.ok) return fail(describeRejection(sub.result), false);
    await ctx.progress(1, 1, `no alternative proposed: ${r.data.no_variant_reason ?? "no reason given"}`);
    return ok;
  }
  const isDec = known(s, ["Decision"]);
  const isCmp = known(s, ["Component"]);
  const changes: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (const c of r.data.changes) {
    if (c.kind === "choose") {
      const dec = isDec(c.decision);
      const opt = c.option ? keyOf(c.option) : null;
      if (!dec || !opt) continue;
      const d = p(s.byKey.get(dec)!);
      const current = (d.chosen ?? d.recommended) as string | null;
      // Only one of the decision's own options, and a different one from today's.
      if (!(d.options as string[]).includes(opt) || opt === current || seen.has(dec)) continue;
      seen.add(dec);
      changes.push({ kind: "choose", decision: dec, option: opt, note: c.note });
    } else if (c.kind === "remove" || c.kind === "change") {
      const cmp = isCmp(c.component);
      if (!cmp || seen.has(`${c.kind}:${cmp}`)) continue;
      seen.add(`${c.kind}:${cmp}`);
      changes.push({ kind: c.kind, component: cmp, note: c.note });
    } else if (c.kind === "add" && c.name && c.effort_likely !== null) {
      changes.push({ kind: "add", name: c.name, note: c.note, effort_hours: hoursRange(c.effort_low ?? c.effort_likely, c.effort_likely, c.effort_high ?? c.effort_likely) });
    }
  }
  if (!changes.some((c) => c.kind === "choose")) {
    // The check Engine Contracts 10 names: no different option for any decision → not an alternative architecture.
    return fail("EVOLVE's alternative chose no different option for any decision; it is not a different architecture.", true);
  }
  const payload = {
    name: r.data.name, description: r.data.description, draft_branch: `variant/${slug(r.data.name)}`,
    tradeoffs: r.data.tradeoffs.slice(0, 8), decision_state: "proposed", changes: changes.slice(0, 12),
  };
  const sub = await submitInBatches(withProducedBy(ctx, PROMPTS.variant.version, r.calls.at(-1)?.modelId), "EVOLVE",
    [...retire, { op: "create", temp_ref: "new:1", type: "ArchitectureVariant", payload, ...prov("Proposed by EVOLVE from the current design; nothing in it is applied until the user adopts it.") }]);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  const chosen = changes.filter((c) => c.kind === "choose").length;
  await ctx.progress(1, 1, `alternative "${r.data.name}": ${chosen} decision${chosen > 1 ? "s" : ""} differ, ${changes.length - chosen} other change${changes.length - chosen === 1 ? "" : "s"}`);
  return ok;
}

// ---------------------------------------------------------------- EVOLVE.enhancements

async function enhancements(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const s = await buildSlice(ctx.db, ctx.job.project_id, READS);
  // For scale: what QUANTUM estimated each part at, so enhancement estimates are sized against the same yardstick.
  const scale = s.ofType("Component").map((c) => {
    const e = effortOf(s, c.key);
    return e ? `[${c.key}] ${p(c).name}: ${e.low}–${e.high} h` : null;
  }).filter(Boolean);
  const r = await call(env, ctx, "R", "evolve_enhancements", EnhancementsOut,
    `${designBlock(s, env.today())}\n\nCurrent effort estimates of the parts (QUANTUM):\n${scale.join("\n") || "none"}\n\n${PROMPTS.enhancements.task}`, 2800, PROMPTS.enhancements.version);
  const isPart = known(s, ["Component", "FunctionalRequirement", "NonFunctionalRequirement", "DataEntity", "DataStore", "InfrastructureElement", "Interface"]);
  const { over } = capacityLine(s, env.today());
  let demoted = 0;
  const ops: Op[] = replaced(s, "Enhancement");
  const titles = new Set<string>();
  for (const [i, e] of r.data.enhancements.slice(0, 6).entries()) {
    if (titles.has(e.title.toLowerCase())) continue;
    titles.add(e.title.toLowerCase());
    let scope = e.scope;
    // Engine Contracts 10: enhancements respect the deadline. Over capacity, nothing more is a must.
    if (over && scope === "must_for_deadline") {
      scope = "stretch";
      demoted++;
    }
    ops.push({ op: "create", temp_ref: `new:${i + 1}`, type: "Enhancement",
      payload: { title: e.title, description: e.description, category: e.category, scope, decision_state: "proposed", draft_branch: null,
        touches: [...new Set(e.touches.map(isPart).filter((k): k is string => !!k))].slice(0, 8), effort_hours: hoursRange(e.effort_low, e.effort_likely, e.effort_high) },
      ...prov("Suggested by EVOLVE from the requirements and the current design; the effort is EVOLVE's estimate.") });
  }
  const sub = await submitInBatches(withProducedBy(ctx, PROMPTS.enhancements.version, r.calls.at(-1)?.modelId), "EVOLVE", ops);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  const n = ops.filter((o) => o.op === "create").length;
  await ctx.progress(1, 1, `${n} enhancement${n === 1 ? "" : "s"} suggested${demoted ? ` (${demoted} moved to stretch: the effort already exceeds the time available)` : ""}`);
  return ok;
}

// ---------------------------------------------------------------- CORE.impact_reports

export interface Impact {
  affected: string[];
  effort_delta: Range | null;
  cost_delta: null;
  risk_changes: { risk: string | null; change: string }[];
  score_changes: { decision: string; from: string | null; to: string; from_total: number | null; to_total: number | null }[];
  basis_note: string;
}

const effortOf = (s: Slice, key: string) => {
  const e = s.ofType("Estimate").find((x) => p(x).subject === key && p(x).quantity === "effort_hours");
  return e ? (p(e).range as Range) : null;
};
const name = (s: Slice, k: string) => { const x = s.byKey.get(k); return x ? String(p(x).name ?? p(x).title ?? p(x).statement ?? p(x).question ?? k).slice(0, 120) : k; };

/** What an impact report may name as affected (the registry's targets for ImpactReport.affected). */
const AFFECTABLE: ReadonlySet<string> = new Set(REGISTRY.ImpactReport.refFields.find((f) => f.field === "affected")!.targets as readonly string[]);

/** The parts next to a component: what depends on it, its interfaces and the flows through it. */
function neighbours(s: Slice, cmp: string): string[] {
  const out: string[] = [];
  for (const d of s.ofType("Dependency")) if (p(d).to === cmp || p(d).from === cmp) out.push(d.key, String(p(d).from === cmp ? p(d).to : p(d).from));
  for (const i of s.ofType("Interface")) if (p(i).provider === cmp || ((p(i).consumers as string[]) ?? []).includes(cmp)) out.push(i.key);
  for (const f of s.ofType("DataFlow")) if (p(f).from === cmp || p(f).to === cmp) out.push(f.key);
  // Older projects can hold dependencies on technology options; those are not parts a proposal affects.
  return out.filter((k) => AFFECTABLE.has(s.byKey.get(k)?.type ?? ""));
}

/**
 * CORE's Impact Engine (Engine Contracts 10), deterministic: what a proposal affects, how the
 * effort changes, which risks touch what it changes, and for a variant the weighted totals of the
 * options it chooses. Never a model call. What it cannot compute is said in `basis_note`.
 */
export function computeImpact(s: Slice, subject: StoredEntity): Impact {
  const x = p(subject);
  const affected = new Set<string>();
  const notes: string[] = [];
  const scoreChanges: Impact["score_changes"] = [];
  let effort: Range | null = null;
  const add = (r: Range) => (effort = effort ? { low: effort.low + r.low, likely: effort.likely + r.likely, high: effort.high + r.high } : { low: r.low, likely: r.likely, high: r.high });

  if (subject.type === "ArchitectureVariant") {
    const changes = x.changes as Record<string, unknown>[];
    for (const c of changes) {
      if (c.kind === "choose") {
        const dec = String(c.decision);
        affected.add(dec);
        const d = p(s.byKey.get(dec)!);
        const weights = new Map(s.ofType("Criterion").filter((k) => p(k).decision === dec && typeof p(k).weight === "number").map((k) => [k.key, p(k).weight as number]));
        const scores = new Map(s.ofType("Score").filter((k) => p(k).decision === dec).map((k) => [`${p(k).option}|${p(k).criterion}`, p(k).value as number]));
        const totals = weights.size ? recommend(d.options as string[], weights, scores).totals : [];
        const from = (d.chosen ?? d.recommended ?? null) as string | null;
        const total = (o: string | null) => totals.find((t) => t.option === o)?.total ?? null;
        scoreChanges.push({ decision: dec, from, to: String(c.option), from_total: total(from), to_total: total(String(c.option)) });
      } else if (c.kind === "remove" || c.kind === "change") {
        const cmp = String(c.component);
        affected.add(cmp);
        for (const n of neighbours(s, cmp)) affected.add(n);
        if (c.kind === "remove") {
          const e = effortOf(s, cmp);
          if (e) add({ low: -e.high, likely: -e.likely, high: -e.low });
          else notes.push(`${name(s, cmp)} has no effort estimate, so removing it is not counted.`);
        } else notes.push(`The effort of changing ${name(s, cmp)} is not estimated.`);
      } else if (c.kind === "add") {
        add(c.effort_hours as Range);
        notes.push(`Adding "${c.name}" counts EVOLVE's estimate of ${(c.effort_hours as Range).low}–${(c.effort_hours as Range).high} h.`);
      }
    }
    if (scoreChanges.length) notes.push("Score changes are the weighted totals QUANTUM computed at Checkpoint 3.");
    if (!changes.some((c) => c.kind !== "choose")) notes.push("Choosing other options changes no estimate VISION holds; the parts are re-estimated only after adoption.");
  } else {
    for (const t of (x.touches as string[]) ?? []) {
      if (!s.byKey.has(t)) continue;
      affected.add(t);
      if (t.startsWith("CMP-")) for (const d of s.ofType("Dependency")) if (p(d).to === t && s.byKey.has(String(p(d).from))) affected.add(String(p(d).from));
    }
    const own = x.effort_hours as Range;
    add(own);
    notes.push(`Effort is EVOLVE's estimate for the enhancement (${own.low}–${own.high} h).`);
    // A sanity check the user sees: an enhancement to existing parts rarely costs more than building them did.
    const touched = ((x.touches as string[]) ?? []).filter((t) => s.byKey.get(t)?.type === "Component").map((t) => effortOf(s, t)).filter((r): r is Range => !!r);
    const base = touched.reduce((a, r) => a + r.likely, 0);
    if (touched.length && own.likely > base) {
      notes.push(`That is more than the current estimates of all the components it touches together (likely ${Math.round(base)} h): treat it with caution.`);
    }
  }
  notes.push("Monthly cost changes are not computed in this version.");

  // Risks to re-check: those linked to something this proposal changes (VERITAS's `affects` links),
  // schedule risks when the effort moves, and skill and technical risks when technology choices change.
  const riskChanges = new Map<string, string>();
  for (const r of s.relations) {
    if (r.link_type === "affects" && affected.has(r.to_key) && s.byKey.get(r.from_key)?.type === "Risk") {
      riskChanges.set(r.from_key, `Affects ${name(s, r.to_key)} (${r.to_key}), which this proposal changes: re-check its likelihood and impact.`);
    }
  }
  const e = effort as Range | null;
  const choosesTech = subject.type === "ArchitectureVariant" && (x.changes as Record<string, unknown>[]).some((c) => c.kind === "choose");
  for (const r of s.ofType("Risk")) {
    if (riskChanges.has(r.key)) continue;
    const cat = p(r).category;
    if (cat === "schedule" && e && e.likely !== 0) {
      riskChanges.set(r.key, e.likely > 0 ? `Adds about ${Math.round(e.likely)} h of work: this schedule risk is likely to grow.` : `Removes about ${Math.round(-e.likely)} h of work: this schedule risk may shrink.`);
    } else if ((cat === "skill" || cat === "technical") && choosesTech) {
      riskChanges.set(r.key, "Changes technology choices: re-check what the team must learn and what could fail.");
    }
  }
  const riskList = [...riskChanges].slice(0, 12).map(([risk, change]) => ({ risk, change: change.slice(0, 300) }));
  for (const { risk } of riskList) affected.add(risk);
  const round = (r: Range | null) => (r ? { low: Math.round(r.low), likely: Math.round(r.likely), high: Math.round(r.high), unit: "hours" } : null);
  return {
    affected: [...affected].filter((k) => AFFECTABLE.has(s.byKey.get(k)?.type ?? "")).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).slice(0, 40),
    effort_delta: round(effort),
    cost_delta: null,
    risk_changes: riskList,
    score_changes: scoreChanges,
    basis_note: notes.join(" ").slice(0, 600),
  };
}

async function impactReports(ctx: TaskContext): Promise<TaskOutcome> {
  const s = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const subjects = [...s.ofType("ArchitectureVariant"), ...s.ofType("Enhancement")].filter((e) => p(e).decision_state === "proposed");
  const ops: Op[] = s.ofType("ImpactReport").map((r) => ({ op: "retire", id: r.key, to: "rejected", replacement: null, reason: "Recomputed." }));
  subjects.forEach((e, i) => {
    const imp = computeImpact(s, e);
    ops.push({ op: "create", temp_ref: `new:${i + 1}`, type: "ImpactReport", payload: { subject: e.key, ...imp, summary: null },
      provenance: { kind: "derived", excerpt_refs: [], assumption_refs: [], basis_note: "Computed by CORE's Impact Engine from the design, the estimates and the scores." },
      confidence: { level: "high", justification: "Deterministic computation over the Project Model." } });
  });
  const sub = await submitInBatches(withProducedBy(ctx, "core.impact@1", undefined), "CORE", ops);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  await ctx.progress(1, 1, `${subjects.length} impact report${subjects.length === 1 ? "" : "s"} computed`);
  return ok;
}

// ---------------------------------------------------------------- EVOLVE.summaries

const fmtRange = (r: Range | null | undefined, sign = false) => {
  if (!r) return "not computed";
  const f = (n: number) => (sign && n > 0 ? `+${n}` : `${n}`);
  return `${f(r.low)} to ${f(r.high)} h (likely ${f(r.likely)})`;
};

async function summaries(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const s = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const ctxView = (s.ofType("ProjectContext")[0]?.payload ?? null) as ProjectContextView | null;
  const reports = s.ofType("ImpactReport");
  const lines = reports.map((r) => {
    const x = p(r);
    const subj = s.byKey.get(String(x.subject));
    if (!subj) return "";
    const sp = p(subj);
    const head = subj.type === "ArchitectureVariant"
      ? `[${subj.key}] Alternative architecture "${sp.name}": ${sp.description} Changes: ${(sp.changes as Record<string, unknown>[]).map((c) => c.kind === "choose" ? `${c.decision} → ${c.option}` : c.kind === "add" ? `add "${c.name}"` : `${c.kind} ${c.component}`).join("; ")}. Tradeoffs: ${(sp.tradeoffs as string[]).join(" | ")}`
      : `[${subj.key}] Enhancement "${sp.title}" (${sp.category}, ${String(sp.scope).replace(/_/g, " ")}): ${sp.description}`;
    const scores = (x.score_changes as Impact["score_changes"]).map((c) => `${c.decision}: ${c.from ? name(s, c.from) : "no choice"} ${c.from_total ?? "?"} → ${name(s, c.to)} ${c.to_total ?? "?"}`);
    return [
      head,
      `Impact [${r.key}], computed by VISION:`,
      `- Effort change: ${x.effort_delta ? fmtRange(x.effort_delta as Range, true) : "not computed (see basis)"}`,
      `- Score changes (weighted totals): ${scores.join("; ") || "none, no decision changes"}`,
      `- Risks to re-check: ${(x.risk_changes as { risk: string | null }[]).map((c) => (c.risk ? `${c.risk} ${name(s, c.risk)}` : "")).filter(Boolean).join("; ") || "none"}`,
      `- Affects: ${(x.affected as string[]).join(", ") || "nothing listed"}`,
      `- Basis: ${x.basis_note}`,
    ].join("\n");
  }).filter(Boolean);
  const noVariant = !s.ofType("ArchitectureVariant").length;
  // Facts the sections must state exactly, computed here rather than left to the model (live run, D34).
  const current = s.ofType("Decision").map((d) => {
    const k = (p(d).chosen ?? p(d).recommended ?? null) as string | null;
    return `[${d.key}] ${p(d).question} Current choice: ${k ? `${name(s, k)} (${k})${p(d).chosen ? "" : ", recommended, not yet chosen"}` : "none"}.`;
  });
  const groups = (["must_for_deadline", "stretch", "future_work"] as const).map((g) => {
    const es = s.ofType("Enhancement").filter((e) => p(e).scope === g).map((e) => `${e.key} ${p(e).title}`);
    return `${g === "must_for_deadline" ? "For the deadline" : g === "stretch" ? "Stretch" : "Future work"}: ${es.join("; ") || "none"}`;
  });
  const r = await call(env, ctx, "F", "evolve_summaries", SummariesOut,
    `${projectContextBlock(ctxView)}\n\n${capacityLine(s, env.today()).line}\n\nCurrent decisions (state them exactly as listed):\n${current.join("\n") || "none"}\n\nEnhancements by scope (use these groups exactly):\n${groups.join("\n")}\n\nProposals and their impact (computed by VISION):\n${lines.join("\n\n") || "none"}${noVariant ? "\n\nNo alternative architecture was proposed." : ""}\n\n${PROMPTS.summaries.task}`,
    3200, PROMPTS.summaries.version);
  const ops: Op[] = [];
  for (const sm of r.data.summaries) {
    const subject = keyOf(sm.subject);
    const rep = reports.find((x) => p(x).subject === subject || x.key === subject);
    if (!rep || ops.some((o) => (o as { id?: string }).id === rep.key)) continue;
    ops.push({ op: "update", id: rep.key, base_version: rep.version, payload: { ...p(rep), summary: normalizeKeys(sm.summary) },
      provenance: { kind: "derived", excerpt_refs: [], assumption_refs: [], basis_note: "Summary written by EVOLVE from the impact CORE computed." },
      confidence: { level: "high", justification: "The figures are CORE's; EVOLVE wrote the words." } });
  }
  const keys = new Set(s.entities.map((e) => e.key));
  let k = 1;
  for (const section of [24, 25]) {
    const sec = r.data.sections.find((x) => x.section === section);
    if (!sec) continue;
    const payload = { section, text: normalizeKeys(sec.text), mentions: [...new Set(sec.mentions.map(keyOf))].filter((m) => keys.has(m)), not_applicable: false, na_justification: null, depth: "basic", gaps_note: null };
    ops.push(narrativeOp(s.ofType("SectionNarrative").find((x) => p(x).section === section), payload, `new:${k++}`, "Written from EVOLVE's proposals and the impact CORE computed."));
  }
  const sub = await submitInBatches(withProducedBy(ctx, PROMPTS.summaries.version, r.calls.at(-1)?.modelId), "EVOLVE", ops);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  const n = ops.filter((o) => o.op === "update" && String((o as { id?: string }).id).startsWith("IMR-")).length;
  await ctx.progress(1, 1, `${n} of ${reports.length} impact summaries · sections ${[24, 25].filter((x) => r.data.sections.some((y) => y.section === x)).join(", ") || "none"} written`);
  return ok;
}

export function evolveHandlers(gw: ModelGateway, opts: { today?: () => Date } = {}): HandlerRegistry {
  const env: Env = { gw, today: opts.today ?? (() => new Date()) };
  return {
    "EVOLVE.alternative_architecture": { version: EVOLVE_VERSION, run: (ctx) => guarded(() => alternativeArchitecture(env, ctx)) },
    "EVOLVE.enhancements": { version: EVOLVE_VERSION, run: (ctx) => guarded(() => enhancements(env, ctx)) },
    "CORE.impact_reports": { version: "1.0", run: (ctx) => guarded(() => impactReports(ctx)) },
    "EVOLVE.summaries": { version: EVOLVE_VERSION, run: (ctx) => guarded(() => summaries(env, ctx)) },
  };
}
