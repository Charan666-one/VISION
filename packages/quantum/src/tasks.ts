import type { HandlerRegistry, StoredEntity, TaskContext, TaskOutcome } from "@vision/core";
import {
  availableHours,
  buildSlice,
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
import { ValidateOut } from "./schemas";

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

export function quantumHandlers(gw: ModelGateway, opts: { today?: () => Date } = {}): HandlerRegistry {
  const today = opts.today ?? (() => new Date());
  return { "QUANTUM.validate": { version: QUANTUM_VERSION, run: (ctx) => guarded(() => validate(gw, today, ctx)) } };
}
