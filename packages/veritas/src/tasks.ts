import type { HandlerRegistry, StoredEntity, TaskContext, TaskOutcome } from "@vision/core";
import {
  RefMap,
  availableHours,
  buildSlice,
  callStructured,
  describeRejection,
  fail,
  guarded,
  narrativeOp,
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
  type Slice,
} from "@vision/engine-kit";
import type { ModelGateway } from "@vision/gateway";
import type { EntityTypeName } from "@vision/model";
import { PROMPTS, SYSTEM, VERITAS_VERSION } from "./prompts";
import { CheckOut, NarrativesOut, Pass1AOut, Pass1BOut, verdictOut } from "./schemas";
import { finalize } from "./finalize";

/**
 * VERITAS in Validate (Engine Contracts 6): checks that ORACLE's claims are supported by the
 * excerpts they cite, validates assumptions, writes feasibility findings, differentiation points
 * and unscored risks, then (after QUANTUM's scores and effort range) the time finding, the verdict
 * and sections 10–12. A blocker rules out "proceed" before the model is asked (deterministic rule).
 */

const OWN: readonly EntityTypeName[] = ["FeasibilityFinding", "FeasibilityVerdict", "DifferentiationPoint", "Risk"];
const READS: readonly EntityTypeName[] = [
  "ProjectContext", "TeamMember", "Problem", "Objective", "Feature", "FunctionalRequirement", "NonFunctionalRequirement", "Constraint",
  "Assumption", "Concept", "Prerequisite", "Source", "SourceExcerpt", "ResearchCoverage", "ExistingSolution", "Approach", "Limitation",
  "Estimate", "OpenQuestion", "SectionNarrative", ...OWN,
];
/** Marks the questions check_claims raises, so a re-run can withdraw them and the verdict can see them. */
export const UNSUPPORTED = "Unsupported claim:";
const CHECK_BATCH = 8;

interface Env {
  gw: ModelGateway;
  today: () => Date;
}

const call = <S extends Parameters<typeof callStructured>[1]["schema"]>(env: Env, ctx: TaskContext, tier: "R" | "F", name: string, schema: S, user: string, maxOut: number, version: string) =>
  callStructured(env.gw, { tier, schemaName: name, schema, system: SYSTEM, user, maxOutputTokens: maxOut, reasoningEffort: "low", meta: taskMeta(ctx, "VERITAS", version), signal: ctx.signal, onWait: ctx.extendDeadline });

const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
const ctxOf = (slice: Slice) => (slice.ofType("ProjectContext")[0]?.payload ?? null) as (ProjectContextView & { hours_per_week: unknown }) | null;
const unsupportedQuestions = (slice: Slice) =>
  slice.ofType("OpenQuestion").filter((q) => q.creator === "VERITAS" && String(p(q).question).startsWith(UNSUPPORTED) && p(q).state === "open");

const sure = (note: string) => ({ provenance: { kind: "inference" as const, excerpt_refs: [], assumption_refs: [], basis_note: note.slice(0, 300) }, confidence: { level: "medium" as const, justification: note.slice(0, 300) } });
const based = (excerpts: string[], level: "low" | "medium" | "high", note: string) => ({
  provenance: { kind: excerpts.length ? ("evidence" as const) : ("inference" as const), excerpt_refs: excerpts, assumption_refs: [], basis_note: note.slice(0, 300) },
  confidence: { level, justification: note.slice(0, 300) },
});

function claimText(e: StoredEntity): string {
  const x = p(e);
  if (e.type === "Limitation") return String(x.statement);
  return `${x.name}: ${x.description}`;
}

/** The evidence ledger shown to the model: every stored excerpt with its source. */
function evidenceBlock(slice: Slice): string {
  const lines = slice.ofType("SourceExcerpt").map((x) => {
    const src = slice.byKey.get(String(p(x).source));
    return `[${x.key}] ${p(x).source}${src ? ` "${String(p(src).title).slice(0, 60)}" (${String(p(src).source_type).replace(/_/g, " ")})` : ""}: "${String(p(x).quote).slice(0, 160)}"`;
  });
  return lines.length ? lines.join("\n") : "No source excerpts were retrieved.";
}

function coverageBlock(slice: Slice): string {
  return slice.ofType("ResearchCoverage").map((c) => `${p(c).category}: ${p(c).status}, ${p(c).result_count} sources${p(c).failure_note ? ` (${p(c).failure_note})` : ""}`).join("\n") || "No research coverage recorded.";
}

function teamBlock(slice: Slice): string {
  const team = slice.ofType("TeamMember").map((t) => p(t) as { name_or_role: string; skills: string[] });
  return team.length ? `Team members: ${team.map((t) => `${t.name_or_role} (${t.skills.join(", ") || "no skills listed"})`).join("; ")}` : "Team members: not described.";
}

function modelBrief(slice: Slice): string {
  const frs = slice.ofType("FunctionalRequirement").filter((f) => p(f).priority === "must" || p(f).priority === "should");
  const prq = slice.ofType("Prerequisite").map((e) => {
    const x = p(e) as { skill: string; required_level: string; team_has_it: string; learning_effort: { low: number; high: number; unit: string } | null };
    return `[${e.key}] ${x.skill} (needs ${x.required_level}; team has it: ${x.team_has_it}${x.learning_effort ? `; learning ${x.learning_effort.low}–${x.learning_effort.high} ${x.learning_effort.unit}` : ""})`;
  });
  return [
    projectContextBlock(ctxOf(slice)),
    teamBlock(slice),
    `Confirmed problem, objectives, features, requirements and constraints:\n${serializeBrief([...slice.ofType("Problem"), ...slice.ofType("Objective"), ...slice.ofType("Feature"), ...frs, ...slice.ofType("NonFunctionalRequirement"), ...slice.ofType("Constraint")], [], 150)}`,
    `Assumptions:\n${slice.ofType("Assumption").map((a) => `[${a.key}] ${p(a).statement} (impact if wrong: ${p(a).impact_if_wrong}; status: ${p(a).status})`).join("\n") || "none"}`,
    `Prerequisites (COGNITO):\n${prq.join("\n") || "none recorded"}`,
  ].join("\n\n");
}

function researchBrief(slice: Slice): string {
  const unsupported = unsupportedQuestions(slice).map((q) => `- ${String(p(q).question).slice(UNSUPPORTED.length).trim()}`);
  return [
    `Research coverage:\n${coverageBlock(slice)}`,
    `Existing solutions (ORACLE):\n${slice.ofType("ExistingSolution").map((e) => `[${e.key}] ${p(e).name} (overlap: ${p(e).overlap}): ${String(p(e).description).slice(0, 150)}`).join("\n") || "none found"}`,
    `Approaches and limitations (ORACLE):\n${serializeBrief([...slice.ofType("Approach"), ...slice.ofType("Limitation")], [], 200) || "none found"}`,
    unsupported.length ? `Claims found NOT supported by their excerpts (do not rely on them):\n${unsupported.join("\n")}` : "",
    `Evidence (verbatim excerpts):\n${evidenceBlock(slice)}`,
  ].filter(Boolean).join("\n\n");
}

/** Earlier unconfirmed output of these types by VERITAS, retired before a re-run writes new output. */
function withdraw(slice: Slice, types: readonly EntityTypeName[], also: (e: StoredEntity) => boolean = () => true): Op[] {
  return slice.entities
    .filter((e) => e.creator === "VERITAS" && types.includes(e.type) && (e.status === "proposed" || e.status === "stale") && also(e))
    .map((e) => ({ op: "retire", id: e.key, to: "rejected", replacement: null, reason: "Replaced by a new validation run." }));
}

// ---------- 1. check claims ----------

async function checkClaims(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const slice = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const earlier = withdraw(slice, ["OpenQuestion"], (q) => String(p(q).question).startsWith(UNSUPPORTED));
  const claims = slice.entities.filter((e) => ["ExistingSolution", "Approach", "Limitation"].includes(e.type) && e.provenance.kind === "evidence");
  if (!claims.length) {
    if (earlier.length) {
      const r = await submitInBatches(ctx, "VERITAS", earlier);
      if (!r.ok) return fail(describeRejection(r.result), false);
    }
    await ctx.progress(1, 1, "no evidence-based claims to check");
    return ok;
  }
  const verdicts: { key: string; supported: string; note: string }[] = [];
  let modelId: string | undefined;
  for (let i = 0; i < claims.length; i += CHECK_BATCH) {
    const batch = claims.slice(i, i + CHECK_BATCH);
    const text = batch.map((e, j) => {
      const quotes = e.provenance.excerpt_refs.map((k) => slice.byKey.get(k)).filter(Boolean).map((x) => `   [${x!.key}] "${String(p(x!).quote).slice(0, 300)}"`);
      return `C${j + 1}. ${claimText(e).slice(0, 500)}\n   cites:\n${quotes.join("\n") || "   (nothing)"}`;
    }).join("\n\n");
    const r = await call(env, ctx, "F", "veritas_check_claims", CheckOut, `Claims to check:\n\n${text}\n\n${PROMPTS.checkClaims.task}`, 1700, PROMPTS.checkClaims.version);
    modelId = r.calls.at(-1)?.modelId ?? modelId;
    batch.forEach((e, j) => {
      const v = r.data.claims.find((c) => c.id.trim().toUpperCase() === `C${j + 1}`);
      // No verdict means the claim was not checked: it is not counted as supported.
      verdicts.push({ key: e.key, supported: v?.supported ?? "unchecked", note: v?.note ?? "The check gave no answer for this claim." });
    });
  }
  const notSupported = verdicts.filter((v) => v.supported === "no");
  const questions = notSupported.map((v) => ({
    question: `${UNSUPPORTED} ${v.key} (${claimText(slice.byKey.get(v.key)!).slice(0, 120)}) is not supported by the excerpts it cites. ${v.note}`.slice(0, 400),
    severity: "affects_verdict",
    about: [v.key],
    target_checkpoint: 2,
    route: "checkpoint",
  }));
  const r = await submitInBatches(withProducedBy(ctx, PROMPTS.checkClaims.version, modelId), "VERITAS", earlier, { open_questions: questions });
  if (!r.ok) return fail(describeRejection(r.result), false);
  const n = (s: string) => verdicts.filter((v) => v.supported === s).length;
  await ctx.progress(1, 1, `${claims.length} claims checked · ${n("yes")} supported · ${n("partly")} partly · ${notSupported.length} not supported${n("unchecked") ? ` · ${n("unchecked")} unchecked` : ""}`);
  return ok;
}

// ---------- 2. validation pass 1 ----------

async function pass1(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  let slice = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const old = withdraw(slice, OWN);
  if (old.length) {
    const r = await submitInBatches(ctx, "VERITAS", old);
    if (!r.ok) return fail(describeRejection(r.result), false);
    slice = await buildSlice(ctx.db, ctx.job.project_id, READS);
  }
  // Two calls, so each fits a free-plan rate window (D32): assumptions and findings, then differentiation and risks.
  const brief = `${modelBrief(slice)}\n\n${researchBrief(slice)}`;
  const ra = await call(env, ctx, "R", "veritas_pass1a", Pass1AOut, `${brief}\n\n${PROMPTS.pass1a.task}`, 2800, PROMPTS.pass1a.version);
  await ctx.progress(1, 2, `${ra.data.assumptions.length} assumptions judged · ${ra.data.findings.length} findings`);
  const shownFindings = ra.data.findings.map((f) => `- ${f.dimension} · ${f.effect}: ${f.finding.slice(0, 160)}`).join("\n");
  const rb = await call(env, ctx, "R", "veritas_pass1b", Pass1BOut, `${brief}\n\nFeasibility findings from part 1 (refer to them by dimension, not by number):\n${shownFindings}\n\n${PROMPTS.pass1b.task}`, 2400, PROMPTS.pass1b.version);
  const d = { ...ra.data, ...rb.data };
  const r = rb;
  const excerpts = new Set(slice.ofType("SourceExcerpt").map((x) => x.key));
  const cite = (ids: readonly string[]) => [...new Set(ids.map((i) => normalizeKeys(i.trim())))].filter((k) => excerpts.has(k)).slice(0, 5);
  const solutions = new Set(slice.ofType("ExistingSolution").map((e) => e.key));
  const refs = new RefMap(new Set(slice.entities.map((e) => e.key)));
  const ops: Op[] = [];

  // Assumption status and note (E9): VERITAS owns only these two fields.
  let validated = 0;
  for (const a of d.assumptions) {
    const target = slice.byKey.get(normalizeKeys(a.key.trim()));
    if (!target || target.type !== "Assumption" || target.user_edited_fields.some((f) => f === "status" || f === "validation_note")) continue;
    const payload = { ...p(target), status: a.status, validation_note: a.note.slice(0, 600) };
    if (payload.status === p(target).status && payload.validation_note === p(target).validation_note) continue;
    ops.push({ op: "update", id: target.key, base_version: target.version, payload, provenance: target.provenance, confidence: target.confidence });
    validated++;
  }

  // Every dimension VERITAS judges here gets at least one finding (Engine Contracts 6, method 2).
  const dims = ["technical", "data", "skill", "cost", "legal_ethical"] as const;
  const findings = d.findings.filter((f, i, all) => all.slice(0, i).filter((g) => g.dimension === f.dimension).length < 3);
  for (const f of findings) {
    const exc = cite(f.excerpt_ids);
    ops.push({ op: "create", temp_ref: refs.add(null), type: "FeasibilityFinding", payload: { dimension: f.dimension, finding: f.finding, effect: f.effect }, ...based(exc, f.confidence, exc.length ? `Supported by ${exc.join(", ")}.` : "VERITAS's judgement from the confirmed model; no excerpt cited.") });
  }
  const missing = dims.filter((dim) => !findings.some((f) => f.dimension === dim));
  for (const dim of missing) {
    ops.push({ op: "create", temp_ref: refs.add(null), type: "FeasibilityFinding",
      payload: { dimension: dim, finding: `Not assessed: the validation gave no finding for the ${dim.replace("_", " and ")} dimension.`, effect: "concern" },
      provenance: { kind: "inference", excerpt_refs: [], assumption_refs: [], basis_note: "Recorded by code because the dimension was missing from the model's answer." },
      confidence: { level: "low", justification: "Missing from the validation answer; treated as a concern rather than as support." } });
  }

  let dropped = 0;
  for (const x of d.differentiation) {
    const compared = [...new Set(x.compared_to.map((k) => normalizeKeys(k.trim())))].filter((k) => solutions.has(k)).slice(0, 10);
    if (!compared.length) {
      dropped++;
      continue; // every differentiation point names what it is compared with
    }
    const exc = cite(x.excerpt_ids);
    ops.push({ op: "create", temp_ref: refs.add(null), type: "DifferentiationPoint", payload: { statement: x.statement, compared_to: compared, strength: x.strength }, ...based(exc, "medium", `Compared with ${compared.join(", ")}.`) });
  }

  const links: Op[] = [];
  for (const k of d.risks) {
    const ref = refs.add(null);
    ops.push({ op: "create", temp_ref: ref, type: "Risk",
      payload: { statement: k.statement, category: riskCategory(k.category), likelihood: null, impact: null, score: null, mitigation: k.mitigation, contingency: k.contingency },
      ...sure("Identified by VERITAS from the confirmed model and research; scored by QUANTUM.") });
    for (const a of k.affects) {
      const t = slice.byKey.get(normalizeKeys(a.trim()));
      if (t?.type === "Assumption") links.push({ op: "link", link_type: "affects", from: ref, to: t.key });
    }
  }
  const sub = await submitInBatches(withProducedBy(ctx, `${PROMPTS.pass1a.version}+${PROMPTS.pass1b.version}`, r.calls.at(-1)?.modelId), "VERITAS", [...ops, ...links]);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  const c = (t: string) => ops.filter((o) => o.type === t).length;
  await ctx.progress(2, 2, `${validated} assumptions checked · ${c("FeasibilityFinding")} findings · ${c("DifferentiationPoint")} differentiation points${dropped ? ` (${dropped} without a comparison left out)` : ""} · ${c("Risk")} risks`);
  return ok;
}

// ---------- 4. verdict and narratives ----------

/** The rule applied before the model is asked: a blocker rules out "proceed". */
export function verdictOptions(effects: readonly string[]): [string, ...string[]] {
  return effects.includes("blocker") ? ["proceed_with_changes", "reconsider"] : ["proceed", "proceed_with_changes", "reconsider"];
}

/** Time effect from the numbers: code sets the floor, the model may only be stricter. */
export function timeFloor(effort: { low: number; likely: number; high: number } | null, cap: { low: number; likely: number; high: number } | null): "supports" | "concern" | "blocker" | null {
  if (!effort || !cap) return null;
  if (effort.low > cap.high) return "blocker";
  if (pert(effort) > cap.likely || effort.high > cap.high) return "concern";
  return "supports";
}
const STRICT = { supports: 0, concern: 1, blocker: 2 } as const;

async function verdictAndNarratives(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  let slice = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const old = withdraw(slice, ["FeasibilityVerdict"]).concat(withdraw(slice, ["FeasibilityFinding"], (f) => p(f).dimension === "time"));
  if (old.length) {
    const r = await submitInBatches(ctx, "VERITAS", old);
    if (!r.ok) return fail(describeRejection(r.result), false);
    slice = await buildSlice(ctx.db, ctx.job.project_id, READS);
  }
  const cx = ctxOf(slice);
  const est = slice.ofType("Estimate").find((e) => p(e).quantity === "effort_hours" && slice.byKey.get(String(p(e).subject))?.type === "ProjectContext");
  const effort = est ? (p(est).range as { low: number; likely: number; high: number; unit: string }) : null;
  const cap = availableHours(cx, env.today());
  const floor = timeFloor(effort, cap);
  const numbers = [
    effort ? `Effort estimate (QUANTUM, ${est!.key}): ${effort.low}–${effort.high} hours, most likely ${effort.likely}, expected (PERT) ${pert(effort)}.` : "Effort estimate: not available.",
    cap ? `Available before the deadline: ${cap.low}–${cap.high} hours (most likely ${cap.likely}) over ${cap.weeks} weeks for the team.` : "Available hours: unknown (no deadline or no hours per week given), so time feasibility cannot be computed; say so.",
    floor ? `Computed comparison: ${floor === "blocker" ? "even the lowest effort exceeds the most hours available" : floor === "concern" ? "the expected effort exceeds the most likely hours available, or the high effort exceeds the most available" : "the expected effort fits within the most likely hours available"}.` : "",
  ].filter(Boolean).join("\n");

  const findings = slice.ofType("FeasibilityFinding");
  const risks = slice.ofType("Risk").sort((a, b) => Number(p(b).score ?? 0) - Number(p(a).score ?? 0));
  const options = verdictOptions(findings.map((f) => String(p(f).effect)).concat(floor === "blocker" ? ["blocker"] : []));
  const lists = [
    `Feasibility findings:\n${findings.map((f) => `[${f.key}] ${p(f).dimension} · ${p(f).effect}: ${String(p(f).finding).slice(0, 260)}`).join("\n")}`,
    `Risks, highest score first:\n${risks.map((k) => `[${k.key}] ${p(k).category} · score ${p(k).score ?? "unscored"} (likelihood ${p(k).likelihood ?? "?"}, impact ${p(k).impact ?? "?"}): ${String(p(k).statement).slice(0, 200)}`).join("\n") || "none"}`,
    `Differentiation:\n${slice.ofType("DifferentiationPoint").map((x) => `[${x.key}] ${p(x).strength}: ${p(x).statement}`).join("\n") || "none"}`,
    `Research coverage:\n${coverageBlock(slice)}`,
    unsupportedQuestions(slice).length ? `Unsupported claims: ${unsupportedQuestions(slice).length}` : "",
  ].filter(Boolean).join("\n\n");
  const schema = verdictOut(options);
  const v = await call(env, ctx, "R", "veritas_verdict", schema,
    `${projectContextBlock(cx)}\n${teamBlock(slice)}\n\nTime:\n${numbers}\n\n${lists}\n\nVerdict options you may choose: ${options.join(", ")}.${options.length === 2 ? " (A finding is a blocker, so \"proceed\" is not available.)" : ""}\n\n${PROMPTS.verdict.task}`,
    2500, PROMPTS.verdict.version);
  const d = v.data;
  // Code enforces the floor of the time effect and the blocker rule again after the call.
  const timeEffect = floor && STRICT[floor] > STRICT[d.time_finding.effect] ? floor : d.time_finding.effect;
  const effects = findings.map((f) => String(p(f).effect)).concat(timeEffect);
  const verdict = effects.includes("blocker") && d.verdict === "proceed" ? "proceed_with_changes" : d.verdict;
  const known = new Set(slice.entities.map((e) => e.key));
  const restsOn = [...new Set(d.rests_on.map((k) => normalizeKeys(k.trim())))].filter((k) => known.has(k));
  const timeOps: Op[] = [{
    op: "create", temp_ref: "new:1", type: "FeasibilityFinding",
    payload: { dimension: "time", finding: d.time_finding.finding, effect: timeEffect },
    provenance: { kind: "derived", excerpt_refs: [], assumption_refs: est ? est.provenance.assumption_refs : [], basis_note: `From ${est?.key ?? "no estimate"} against the available hours computed from the project context.` },
    confidence: { level: cap && effort ? "medium" : "low", justification: cap && effort ? "Computed from QUANTUM's range and the stated hours and deadline." : "The effort or the available hours are unknown." },
  }, {
    op: "create", temp_ref: "new:2", type: "FeasibilityVerdict",
    payload: { verdict, reasoning: normalizeKeys(d.reasoning), required_changes: verdict === "proceed" ? [] : d.required_changes },
    provenance: { kind: "inference", excerpt_refs: [], assumption_refs: [], basis_note: `Rests on ${["the time finding", ...restsOn].join(", ")}.`.slice(0, 300) },
    confidence: { level: d.confidence, justification: `VERITAS's verdict from ${findings.length + 1} findings and ${risks.length} risks.` },
  }];
  const r1 = await submitInBatches(withProducedBy(ctx, PROMPTS.verdict.version, v.calls.at(-1)?.modelId), "VERITAS", timeOps);
  if (!r1.ok) return fail(describeRejection(r1.result), false);
  await ctx.progress(1, 2, `verdict: ${verdict.replace(/_/g, " ")} (${d.confidence} confidence) · time ${timeEffect}`);

  // Sections 10–12.
  slice = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const verdictE = slice.ofType("FeasibilityVerdict")[0]!;
  const n = await call(env, ctx, "F", "veritas_narratives", NarrativesOut,
    `${projectContextBlock(cx)}\n\nConstraints and assumptions:\n${serializeBrief([...slice.ofType("Constraint"), ...slice.ofType("Assumption")], [], 220)}\nAssumption statuses: ${slice.ofType("Assumption").map((a) => `${a.key} ${p(a).status}`).join("; ")}\n\nExisting solutions:\n${slice.ofType("ExistingSolution").map((e) => `[${e.key}] ${p(e).name} (overlap ${p(e).overlap})`).join("\n") || "none"}\n\n${lists}\n\nTime:\n${numbers}\n\nVerdict [${verdictE.key}]: ${verdict}. ${p(verdictE).reasoning}\nRequired changes: ${(p(verdictE).required_changes as string[]).join("; ") || "none"}\n\n${PROMPTS.narratives.task}`,
    3500, PROMPTS.narratives.version);
  const known2 = new Set(slice.entities.map((e) => e.key));
  const gaps = slice.ofType("ResearchCoverage").filter((c) => p(c).status !== "complete").map((c) => `${p(c).category} research ${p(c).status === "failed" ? "missing" : "incomplete"}`);
  const nar: Op[] = [];
  let k = 1;
  for (const section of [10, 11, 12]) {
    const s = n.data.sections.find((x) => x.section === section);
    if (!s) continue;
    const payload = { section, text: normalizeKeys(s.text), mentions: [...new Set(s.mentions.map(normalizeKeys))].filter((m) => known2.has(m)), not_applicable: false, na_justification: null, depth: "basic", gaps_note: section === 10 && gaps.length ? gaps.join("; ") : null };
    nar.push(narrativeOp(slice.ofType("SectionNarrative").find((x) => p(x).section === section), payload, `new:${k++}`, "Written from the validation findings, risks and verdict."));
  }
  const r2 = await submitInBatches(withProducedBy(ctx, PROMPTS.narratives.version, n.calls.at(-1)?.modelId), "VERITAS", nar);
  if (!r2.ok) return fail(describeRejection(r2.result), false);
  await ctx.progress(2, 2, `sections ${nar.map((o) => (o.payload as { section: number }).section).join(", ") || "none"} written`);
  return ok;
}

export function veritasHandlers(gw: ModelGateway, opts: { today?: () => Date } = {}): HandlerRegistry {
  const env: Env = { gw, today: opts.today ?? (() => new Date()) };
  const h = (fn: (env: Env, ctx: TaskContext) => Promise<TaskOutcome>) => ({ version: VERITAS_VERSION, run: (ctx: TaskContext) => guarded(() => fn(env, ctx)) });
  return {
    "VERITAS.check_claims": h(checkClaims),
    "VERITAS.validation_pass_1": h(pass1),
    "VERITAS.verdict_and_narratives": h(verdictAndNarratives),
    "VERITAS.finalize": h(finalize),
  };
}

const RISK_CATEGORIES = ["technical", "schedule", "cost", "skill", "data", "legal_ethical", "dependency", "security", "other"] as const;
/** The model names the category freely; anything outside the spec's list is recorded as "other". */
export function riskCategory(c: string): (typeof RISK_CATEGORIES)[number] {
  const k = c.trim().toLowerCase().replace(/[\s&/-]+/g, "_").replace(/^legal$|^ethical$|^legal_and_ethical$|^privacy$/, "legal_ethical").replace(/^time$/, "schedule");
  return (RISK_CATEGORIES as readonly string[]).includes(k) ? (k as (typeof RISK_CATEGORIES)[number]) : "other";
}

