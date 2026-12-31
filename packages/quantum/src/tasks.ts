import type { HandlerRegistry, StoredEntity, TaskContext, TaskOutcome } from "@vision/core";
import {
  availableHours,
  buildSlice,
  componentLines,
  decisionLines,
  infrastructureLines,
  narrativeOp,
  callStructured,
  describeRejection,
  fail,
  guarded,
  normalizeKeys,
  ok,
  pert,
  projectContextBlock,
  serializeBrief,
  submitInBatches,
  taskMeta,
  withProducedBy,
  type Op,
  type ProjectContextView,
} from "@vision/engine-kit";
import type { ModelGateway } from "@vision/gateway";
import type { EntityTypeName } from "@vision/model";
import { PROMPTS, QUANTUM_VERSION, SYSTEM } from "./prompts";
import { EstimatesOut, NarrativeOut, ScoresOut, ValidateOut } from "./schemas";

/**
 * QUANTUM's Validate task (Engine Contracts 9, E6): a whole-project effort range and the risk
 * scores for Checkpoint 2. The model gives three-point build hours and 1–5 scores; code sorts the
 * range, adds the learning effort COGNITO estimated for skill gaps, computes the expected value
 * and the comparison with the team's available hours. CORE derives each risk's score.
 */

const READS: readonly EntityTypeName[] = [
  "ProjectContext", "TeamMember", "Feature", "FunctionalRequirement", "NonFunctionalRequirement", "Constraint", "Prerequisite", "Risk", "Assumption", "FeasibilityFinding", "Estimate",
];

type Range = { low: number; likely: number; high: number };
const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
const sorted = (r: Range): Range => {
  const [low, likely, high] = [r.low, r.likely, r.high].sort((a, b) => a - b) as [number, number, number];
  return { low, likely, high };
};
const round = (r: Range): Range => ({ low: Math.round(r.low), likely: Math.round(r.likely), high: Math.round(r.high) });

/** Learning hours for skills the team lacks (no, unknown: all of it; partly: half). */
export function learningHours(prereqs: readonly StoredEntity[]): { range: Range; keys: string[] } {
  const total = { low: 0, likely: 0, high: 0 };
  const keys: string[] = [];
  for (const e of prereqs) {
    const x = p(e) as { team_has_it: string; learning_effort: (Range & { unit: string }) | null };
    if (!x.learning_effort || x.team_has_it === "yes") continue;
    const f = x.team_has_it === "partly" ? 0.5 : 1;
    const perHour = x.learning_effort.unit.startsWith("hour") ? 1 : x.learning_effort.unit.startsWith("day") ? 8 : x.learning_effort.unit.startsWith("week") ? 40 : null;
    if (perHour === null) continue;
    total.low += x.learning_effort.low * perHour * f;
    total.likely += x.learning_effort.likely * perHour * f;
    total.high += x.learning_effort.high * perHour * f;
    keys.push(e.key);
  }
  return { range: round(total), keys };
}

async function validate(gw: ModelGateway, today: () => Date, ctx: TaskContext): Promise<TaskOutcome> {
  const slice = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const cxE = slice.ofType("ProjectContext")[0];
  if (!cxE) return fail("the project context is missing", false);
  const cx = p(cxE) as unknown as ProjectContextView & { hours_per_week: unknown };
  const frs = slice.ofType("FunctionalRequirement").filter((f) => p(f).priority === "must" || p(f).priority === "should");
  const risks = slice.ofType("Risk");
  const team = slice.ofType("TeamMember").map((t) => p(t) as { name_or_role: string; skills: string[] });
  const user = [
    projectContextBlock(cx),
    team.length ? `Team: ${team.map((t) => `${t.name_or_role} (${t.skills.join(", ") || "no skills listed"})`).join("; ")}` : "Team: not described.",
    `Features and requirements to build:\n${serializeBrief([...slice.ofType("Feature").filter((f) => p(f).priority !== "wont"), ...frs, ...slice.ofType("NonFunctionalRequirement")], [], 180)}`,
    `Constraints:\n${serializeBrief(slice.ofType("Constraint"), [], 160) || "none"}`,
    `Feasibility findings so far:\n${slice.ofType("FeasibilityFinding").map((f) => `[${f.key}] ${p(f).dimension} · ${p(f).effect}: ${String(p(f).finding).slice(0, 200)}`).join("\n") || "none"}`,
    `Risks to score:\n${risks.map((k) => `[${k.key}] ${p(k).category}: ${p(k).statement}`).join("\n") || "none"}`,
    PROMPTS.validate.task,
  ].join("\n\n");
  const r = await callStructured(gw, {
    tier: "R", schemaName: "quantum_validate", schema: ValidateOut, system: SYSTEM, user, maxOutputTokens: 2500, reasoningEffort: "low",
    meta: taskMeta(ctx, "QUANTUM", PROMPTS.validate.version), signal: ctx.signal, onWait: ctx.extendDeadline,
  });
  const d = r.data;

  // Code computes: sort the model's three points, add learning effort, PERT, capacity.
  const build = round(sorted(d.effort));
  const learn = learningHours(slice.ofType("Prerequisite"));
  const total = { low: build.low + learn.range.low, likely: build.likely + learn.range.likely, high: build.high + learn.range.high };
  const cap = availableHours(cx, today());
  const notes = [
    `Build ${build.low}–${build.likely}–${build.high} h (QUANTUM's three-point inputs).`,
    learn.keys.length ? `Learning ${learn.range.low}–${learn.range.likely}–${learn.range.high} h for skill gaps (COGNITO's estimates for ${learn.keys.join(", ")}).` : "No learning effort added (no skill gaps with an estimate).",
    `Expected (PERT) ${pert(total)} h.`,
    cap ? `Available: ${cap.low}–${cap.high} h over ${cap.weeks} weeks.` : "Available hours unknown (no deadline or hours per week).",
  ].join(" ").slice(0, 600);

  const ops: Op[] = d.assumptions.map((a, i) => ({
    op: "create", temp_ref: `new:${i + 1}`, type: "Assumption",
    payload: { statement: a, origin: "inferred_by_engine", status: "unverified", validation_note: null, impact_if_wrong: "medium" },
    provenance: { kind: "inference", excerpt_refs: [], assumption_refs: [], basis_note: "An assumption behind QUANTUM's effort range." },
    confidence: { level: "medium", justification: "Stated by QUANTUM as a basis of the estimate." },
  }));
  ops.push({
    op: "create", temp_ref: `new:${ops.length + 1}`, type: "Estimate",
    payload: { subject: cxE.key, quantity: "effort_hours", range: { ...total, unit: "hours" }, method: "three_point", notes },
    provenance: { kind: "estimate", excerpt_refs: [], assumption_refs: d.assumptions.map((_, i) => `new:${i + 1}`), basis_note: d.basis },
    confidence: { level: d.confidence, justification: d.basis.slice(0, 300) },
  });
  // Risk likelihood and impact (QUANTUM's two fields); CORE derives the score.
  let scored = 0;
  for (const s of d.risks) {
    const k = slice.byKey.get(normalizeKeys(s.key.trim()));
    if (!k || k.type !== "Risk" || k.user_edited_fields.some((f) => f === "likelihood" || f === "impact")) continue;
    ops.push({ op: "update", id: k.key, base_version: k.version, payload: { ...p(k), likelihood: s.likelihood, impact: s.impact }, provenance: k.provenance, confidence: k.confidence });
    scored++;
  }
  // Withdraw an earlier unconfirmed whole-project effort estimate (re-run).
  for (const e of slice.ofType("Estimate").filter((e) => e.creator === "QUANTUM" && e.status === "proposed" && p(e).subject === cxE.key && p(e).quantity === "effort_hours")) {
    ops.push({ op: "retire", id: e.key, to: "rejected", replacement: null, reason: "Replaced by a new estimate." });
  }
  const sub = await submitInBatches(withProducedBy(ctx, PROMPTS.validate.version, r.calls.at(-1)?.modelId), "QUANTUM", ops);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  const unscored = risks.length - scored;
  await ctx.progress(1, 1, `effort ${total.low}–${total.high} h (expected ${pert(total)})${cap ? ` · ${cap.likely} h available` : ""} · ${scored} risks scored${unscored ? ` · ${unscored} unscored` : ""}`);
  return ok;
}

// ---------- MapAndQuantify: full estimates and decision scoring ----------

const MQ_READS: readonly EntityTypeName[] = [
  "ProjectContext", "TeamMember", "NonFunctionalRequirement", "Constraint", "Prerequisite", "Assumption", "Estimate",
  "Component", "Responsibility", "InfrastructureElement", "TechnologyOption", "Decision", "Criterion", "Score", "SectionNarrative",
];

/** Weights from 1–5 importance values: proportional, rounded to 3 decimals, summing to exactly 1 (G7). */
export function weightsFrom(importance: readonly number[]): number[] {
  const total = importance.reduce((a, b) => a + b, 0);
  if (!importance.length || total <= 0) return importance.map(() => 0);
  const w = importance.map((i) => Math.round((i / total) * 1000) / 1000);
  const drift = Math.round((1 - w.reduce((a, b) => a + b, 0)) * 1000) / 1000;
  w[w.indexOf(Math.max(...w))]! += drift;
  return w.map((x) => Math.round(x * 1000) / 1000);
}

/**
 * Weighted totals per option (a missing score counts as 0 and is reported). The recommendation is
 * the highest total; equal totals are a tie, reported rather than broken silently.
 */
export function recommend(options: readonly string[], weights: ReadonlyMap<string, number>, scores: ReadonlyMap<string, number>) {
  const totals = options.map((o) => {
    let total = 0;
    let missing = 0;
    for (const [crt, w] of weights) {
      const v = scores.get(`${o}|${crt}`);
      if (v === undefined) missing++;
      total += w * (v ?? 0);
    }
    return { option: o, total: Math.round(total * 100) / 100, missing };
  });
  const best = Math.max(...totals.map((t) => t.total));
  const top = totals.filter((t) => t.total === best).map((t) => t.option);
  return { totals, recommended: top[0] ?? null, tie: top.length > 1 ? top : [] };
}

const sumRanges = (rs: readonly Range[]): Range => rs.reduce((a, r) => ({ low: a.low + r.low, likely: a.likely + r.likely, high: a.high + r.high }), { low: 0, likely: 0, high: 0 });

async function estimatesAndScoring(gw: ModelGateway, today: () => Date, ctx: TaskContext): Promise<TaskOutcome> {
  let slice = await buildSlice(ctx.db, ctx.job.project_id, MQ_READS);
  const cxE = slice.ofType("ProjectContext")[0];
  if (!cxE) return fail("the project context is missing", false);
  const cx = p(cxE) as unknown as ProjectContextView & { hours_per_week: unknown };
  const team = slice.ofType("TeamMember").map((t) => p(t) as { name_or_role: string; skills: string[] });
  const teamLine = team.length ? `Team: ${team.map((t) => `${t.name_or_role} (${t.skills.join(", ") || "no skills listed"})`).join("; ")}` : "Team: not described.";
  const call = <S extends Parameters<typeof callStructured>[1]["schema"]>(tier: "R" | "F", name: string, schema: S, user: string, maxOut: number, version: string) =>
    callStructured(gw, { tier, schemaName: name, schema, system: SYSTEM, user, maxOutputTokens: maxOut, reasoningEffort: "low", meta: taskMeta(ctx, "QUANTUM", version), signal: ctx.signal, onWait: ctx.extendDeadline });

  // 1. Effort per component and monthly cost per infrastructure element.
  const built = slice.ofType("Component").filter((c) => !p(c).is_external);
  const infra = slice.ofType("InfrastructureElement");
  const e = await call("R", "quantum_estimates", EstimatesOut,
    [projectContextBlock(cx), teamLine, `Components to estimate:\n${componentLines(slice).filter((l) => built.some((c) => l.startsWith(`[${c.key}]`))).join("\n")}`,
      `Infrastructure to cost:\n${infrastructureLines(slice).join("\n") || "none"}`, `Quality requirements and constraints:\n${serializeBrief([...slice.ofType("NonFunctionalRequirement"), ...slice.ofType("Constraint")], [], 140)}`, PROMPTS.estimates.task].join("\n\n"),
    2800, PROMPTS.estimates.version);
  const d = e.data;
  const ops: Op[] = [];
  const asmRef = new Map<string, string>();
  d.assumptions.forEach((a, i) => {
    const ref = `new:${i + 1}`;
    asmRef.set(a.id.trim(), ref);
    ops.push({ op: "create", temp_ref: ref, type: "Assumption", payload: { statement: a.statement, origin: "inferred_by_engine", status: "unverified", validation_note: null, impact_if_wrong: "medium" },
      provenance: { kind: "inference", excerpt_refs: [], assumption_refs: [], basis_note: "An assumption behind QUANTUM's effort and cost estimates." }, confidence: { level: "medium", justification: "Stated by QUANTUM as a basis of its estimates." } });
  });
  const allAsm = [...asmRef.values()];
  const asmOf = (ids: readonly string[]) => {
    const r = [...new Set(ids.map((i) => asmRef.get(i.trim())).filter((x): x is string => !!x))];
    return r.length ? r : allAsm; // G8: every estimate rests on at least one assumption.
  };
  let n = ops.length + 1;
  const compRanges: Range[] = [];
  const estimated: string[] = [];
  for (const c of d.components) {
    const k = built.find((b) => b.key === normalizeKeys(c.key.trim()));
    if (!k || estimated.includes(k.key)) continue;
    const r = round(sorted(c.hours));
    compRanges.push(r);
    estimated.push(k.key);
    ops.push({ op: "create", temp_ref: `new:${n++}`, type: "Estimate", payload: { subject: k.key, quantity: "effort_hours", range: { ...r, unit: "hours" }, method: "three_point", notes: `Build hours for ${p(k).name}. Expected (PERT) ${pert(r)} h.` },
      provenance: { kind: "estimate", excerpt_refs: [], assumption_refs: asmOf(c.assumption_ids), basis_note: c.basis }, confidence: { level: d.confidence, justification: c.basis.slice(0, 300) } });
  }
  const costRanges: Range[] = [];
  const costed: string[] = [];
  for (const c of d.infrastructure) {
    const k = infra.find((b) => b.key === normalizeKeys(c.key.trim()));
    if (!k || costed.includes(k.key)) continue;
    const r = sorted(c.monthly_cost);
    costRanges.push(r);
    costed.push(k.key);
    ops.push({ op: "create", temp_ref: `new:${n++}`, type: "Estimate", payload: { subject: k.key, quantity: "monthly_cost", range: { ...r, unit: `${d.currency}/month` }, method: "three_point", notes: `${c.price_basis === "evidence" ? "Price from the listed evidence" : "Price is an assumption, not a quote"}: ${c.basis}`.slice(0, 600) },
      provenance: { kind: "estimate", excerpt_refs: [], assumption_refs: asmOf(c.assumption_ids), basis_note: c.basis }, confidence: { level: c.price_basis === "evidence" ? d.confidence : "low", justification: c.price_basis === "evidence" ? c.basis.slice(0, 300) : "The price is QUANTUM's assumption." } });
  }
  // Roll-ups (code): whole-project effort = components + learning; monthly cost = sum of elements.
  const learn = learningHours(slice.ofType("Prerequisite"));
  const build = sumRanges(compRanges);
  const total = round(sumRanges([build, learn.range]));
  const cap = availableHours(cx, today());
  const missingComps = built.filter((b) => !estimated.includes(b.key)).map((b) => b.key);
  const effortNotes = [
    `Roll-up of ${estimated.length} component estimates: build ${build.low}–${build.likely}–${build.high} h.`,
    learn.keys.length ? `Learning ${learn.range.low}–${learn.range.likely}–${learn.range.high} h for skill gaps (${learn.keys.join(", ")}).` : "No learning effort added.",
    `Expected (PERT) ${pert(total)} h.`,
    cap ? `Available: ${cap.low}–${cap.high} h over ${cap.weeks} weeks.` : "Available hours unknown.",
    missingComps.length ? `Not estimated: ${missingComps.join(", ")}.` : "",
  ].join(" ").trim().slice(0, 600);
  const effortProv = { provenance: { kind: "estimate" as const, excerpt_refs: [], assumption_refs: allAsm, basis_note: "Sum of QUANTUM's component estimates plus COGNITO's learning estimates, computed in code." }, confidence: { level: d.confidence, justification: "A roll-up of the component ranges; summing lows and highs widens the range on purpose." } };
  const oldEffort = slice.ofType("Estimate").find((x) => x.creator === "QUANTUM" && p(x).subject === cxE.key && p(x).quantity === "effort_hours");
  const effortPayload = { subject: cxE.key, quantity: "effort_hours", range: { ...total, unit: "hours" }, method: "three_point", notes: effortNotes };
  if (oldEffort && oldEffort.status !== "confirmed" && oldEffort.user_edited_fields.length === 0) ops.push({ op: "update", id: oldEffort.key, base_version: oldEffort.version, payload: effortPayload, ...effortProv });
  else ops.push({ op: "create", temp_ref: `new:${n++}`, type: "Estimate", payload: effortPayload, ...effortProv });
  if (costRanges.length) {
    const cost = sumRanges(costRanges);
    ops.push({ op: "create", temp_ref: `new:${n++}`, type: "Estimate", payload: { subject: cxE.key, quantity: "monthly_cost", range: { low: Math.round(cost.low * 100) / 100, likely: Math.round(cost.likely * 100) / 100, high: Math.round(cost.high * 100) / 100, unit: `${d.currency}/month` }, method: "three_point", notes: `Sum of ${costRanges.length} infrastructure estimates (${costed.join(", ")}), computed in code.` },
      provenance: { kind: "estimate", excerpt_refs: [], assumption_refs: allAsm, basis_note: "Sum of QUANTUM's monthly cost estimates, computed in code." }, confidence: { level: "low", justification: "Prices are mostly assumptions until checked against a provider's pricing." } });
  }
  // Withdraw earlier unconfirmed per-part estimates, the project cost roll-up and scores (re-run).
  for (const x of slice.entities.filter((x) => x.creator === "QUANTUM" && x.status === "proposed" && ((x.type === "Estimate" && (p(x).subject !== cxE.key || p(x).quantity === "monthly_cost")) || x.type === "Score"))) {
    ops.push({ op: "retire", id: x.key, to: "rejected", replacement: null, reason: "Replaced by a new estimate." });
  }
  const sub = await submitInBatches(withProducedBy(ctx, PROMPTS.estimates.version, e.calls.at(-1)?.modelId), "QUANTUM", ops);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  await ctx.progress(1, 3, `effort ${total.low}–${total.high} h (expected ${pert(total)}) over ${estimated.length} components${costRanges.length ? ` · ${costed.length} cost estimates` : ""}`);

  // 2. Decision scoring, in batches so each call stays small. Code computes weights, totals and the recommendation.
  slice = await buildSlice(ctx.db, ctx.job.project_id, MQ_READS);
  const decisions = slice.ofType("Decision");
  const batches: StoredEntity[][] = [];
  let size = 0;
  for (const dec of decisions) {
    const cells = (p(dec).options as string[]).length * slice.ofType("Criterion").filter((c) => p(c).decision === dec.key).length;
    if (!batches.length || size + cells > 24) {
      batches.push([]);
      size = 0;
    }
    batches.at(-1)!.push(dec);
    size += cells;
  }
  const sops: Op[] = [];
  const recs: string[] = [];
  let m = 1;
  let lastModel: string | undefined;
  for (const batch of batches) {
    const sub = { ...slice, entities: slice.entities.filter((x) => x.type !== "Decision" || batch.includes(x)), ofType: (t: EntityTypeName) => (t === "Decision" ? batch : slice.ofType(t)) };
    const r = await call("R", "quantum_scores", ScoresOut, [projectContextBlock(cx), teamLine, `Decisions to score:\n${decisionLines(sub, { rationale: true }).join("\n")}`, PROMPTS.scores.task].join("\n\n"), 2600, PROMPTS.scores.version);
    lastModel = r.calls.at(-1)?.modelId;
    for (const dec of batch) {
      const ans = r.data.decisions.find((x) => normalizeKeys(x.key.trim()) === dec.key);
      const crits = slice.ofType("Criterion").filter((c) => p(c).decision === dec.key);
      const options = p(dec).options as string[];
      if (!ans || !crits.length) continue;
      const importance = crits.map((c) => ans.importance.find((i) => normalizeKeys(i.criterion.trim()) === c.key)?.importance ?? 1);
      const weights = weightsFrom(importance);
      const wmap = new Map(crits.map((c, i) => [c.key, weights[i]!]));
      crits.forEach((c, i) => {
        if (c.user_edited_fields.includes("weight")) return;
        sops.push({ op: "update", id: c.key, base_version: c.version, payload: { ...p(c), weight: weights[i] }, provenance: c.provenance, confidence: c.confidence });
      });
      const smap = new Map<string, number>();
      for (const sc of ans.scores) {
        const o = normalizeKeys(sc.option.trim());
        const c = normalizeKeys(sc.criterion.trim());
        if (!options.includes(o) || !wmap.has(c) || smap.has(`${o}|${c}`)) continue;
        smap.set(`${o}|${c}`, sc.value);
        sops.push({ op: "create", temp_ref: `new:${m++}`, type: "Score", payload: { decision: dec.key, option: o, criterion: c, value: sc.value, justification: sc.justification },
          provenance: { kind: "inference", excerpt_refs: [], assumption_refs: [], basis_note: "QUANTUM's score of this option on this criterion." }, confidence: { level: "medium", justification: sc.justification.slice(0, 300) } });
      }
      const rec = recommend(options, wmap, smap);
      const note = `Weighted totals (computed): ${rec.totals.map((t) => `${t.option} ${t.total}${t.missing ? ` (${t.missing} scores missing)` : ""}`).join(", ")}.${rec.tie.length ? ` Tie between ${rec.tie.join(" and ")}: the first by key is shown as recommended.` : ""}`;
      if (rec.recommended && dec.status !== "confirmed") {
        sops.push({ op: "update", id: dec.key, base_version: dec.version, payload: { ...p(dec), recommended: rec.recommended }, provenance: { ...dec.provenance, basis_note: note.slice(0, 300) }, confidence: dec.confidence });
        recs.push(`${dec.key} → ${rec.recommended}${rec.tie.length ? " (tie)" : ""}`);
      }
    }
  }
  const sub2 = await submitInBatches(withProducedBy(ctx, PROMPTS.scores.version, lastModel), "QUANTUM", sops);
  if (!sub2.ok) return fail(describeRejection(sub2.result), false);
  await ctx.progress(2, 3, `${recs.length} of ${decisions.length} decisions scored${recs.length ? `: ${recs.join("; ")}` : ""}`);

  // 3. Section 22.
  slice = await buildSlice(ctx.db, ctx.job.project_id, MQ_READS);
  const estLines = slice.ofType("Estimate").map((x) => {
    const r = p(x).range as Range & { unit: string };
    return `[${x.key}] ${p(x).quantity} for ${p(x).subject}: ${r.low}–${r.likely}–${r.high} ${r.unit}. ${String(p(x).notes ?? "").slice(0, 200)}`;
  });
  const asmLines = slice.ofType("Assumption").filter((a) => a.creator === "QUANTUM").map((a) => `[${a.key}] ${p(a).statement}`);
  const cap2 = availableHours(cx, today());
  const effortNow = slice.ofType("Estimate").find((x) => p(x).subject === cxE.key && p(x).quantity === "effort_hours");
  const er = effortNow ? (p(effortNow).range as Range) : null;
  const capacity = !er ? "Capacity: no whole-project effort estimate." : !cap2 ? `Capacity: expected effort ${pert(er)} h (range ${er.low}–${er.high} h); the available time is unknown (no deadline or hours per week given).`
    : `Capacity: expected effort ${pert(er)} h (range ${er.low}–${er.high} h) against ${cap2.low}–${cap2.high} h available over ${cap2.weeks} weeks: ${er.low > cap2.high ? `the effort exceeds the available time, about ${Math.round((pert(er) / Math.max(cap2.likely, 1)) * 10) / 10} times what is available` : er.high <= cap2.low ? "the available time covers the effort" : "the available time covers part of the range; it is tight"}.`;
  const nr = await call("F", "quantum_narrative", NarrativeOut,
    [projectContextBlock(cx), capacity, `Estimates:\n${estLines.join("\n")}`, `Assumptions:\n${asmLines.join("\n") || "none"}`, `Decisions (weights and recommendations computed by code):\n${decisionLines(slice).join("\n")}`, PROMPTS.narrative.task].join("\n\n"),
    1800, PROMPTS.narrative.version);
  const keys = new Set(slice.entities.map((x) => x.key));
  const payload = { section: 22, text: normalizeKeys(nr.data.text), mentions: [...new Set(nr.data.mentions.map((k) => normalizeKeys(k.trim())))].filter((k) => keys.has(k)), not_applicable: false, na_justification: null, depth: "basic", gaps_note: null };
  const sub3 = await submitInBatches(withProducedBy(ctx, PROMPTS.narrative.version, nr.calls.at(-1)?.modelId), "QUANTUM",
    [narrativeOp(slice.ofType("SectionNarrative").find((x) => p(x).section === 22), payload, "new:1", "Written from QUANTUM's estimates and decision scores.")]);
  if (!sub3.ok) return fail(describeRejection(sub3.result), false);
  await ctx.progress(3, 3, "section 22 written");
  return ok;
}

export function quantumHandlers(gw: ModelGateway, opts: { today?: () => Date } = {}): HandlerRegistry {
  const today = opts.today ?? (() => new Date());
  return {
    "QUANTUM.validate": { version: QUANTUM_VERSION, run: (ctx) => guarded(() => validate(gw, today, ctx)) },
    "QUANTUM.estimates_and_scoring": { version: QUANTUM_VERSION, run: (ctx) => guarded(() => estimatesAndScoring(gw, today, ctx)) },
  };
}
