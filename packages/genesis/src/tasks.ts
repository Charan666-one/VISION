import { LET_VISION_ASSUME, type HandlerRegistry, type StoredEntity, type TaskContext, type TaskOutcome } from "@vision/core";
import {
  RefMap,
  buildSlice,
  callStructured,
  describeRejection,
  projectContextBlock,
  provenanceOf,
  serialize,
  serializeBrief,
  submitInBatches,
  normalizeKeys,
  narrativeOp,
  type Basis,
  type Op,
  type ProjectContextView,
  type Slice,
} from "@vision/engine-kit";
import { GatewayError, type ModelGateway } from "@vision/gateway";
import { REGISTRY, type EntityTypeName } from "@vision/model";
import { GENESIS_VERSION, PROMPTS, SYSTEM } from "./prompts";
import { ApplyOut, ClassifyOut, IntentOut, NarrativesOut, OverviewOut, QuestionsOut, RequirementsOut, SketchOut } from "./schemas";

/** The entity types GENESIS reconstructs (Engine Contracts 3, "Owns"). */
export const RECONSTRUCTION_TYPES: readonly EntityTypeName[] = [
  "Problem", "Objective", "Outcome", "UserPersona", "Feature", "FunctionalRequirement", "NonFunctionalRequirement",
  "Constraint", "SystemInput", "ProcessingStep", "SystemOutput", "ConceptualBlock", "Assumption",
];
const READS: readonly EntityTypeName[] = ["Idea", "ProjectContext", "TeamMember", "OpenQuestion", "SectionNarrative", ...RECONSTRUCTION_TYPES];

/** Separates a clarification question from what VISION would assume (stored in one OpenQuestion text). */
export const ASSUME_MARKER = "\nIf you let VISION assume: ";
export function splitQuestion(text: string): { question: string; ifAssumed: string | null } {
  const i = text.indexOf(ASSUME_MARKER);
  return i < 0 ? { question: text, ifAssumed: null } : { question: text.slice(0, i), ifAssumed: text.slice(i + ASSUME_MARKER.length) };
}

/** D14: at most 7 questions in the round. */
export const MAX_QUESTIONS = 7;
const IMPACT_WEIGHT = { low: 1, medium: 2, high: 3 } as const;

const ok: TaskOutcome = { status: "succeeded" };
const fail = (reason: string, retryable = true): TaskOutcome => ({ status: "failed", reason, retryable });
const DEFAULT_NOTE = "Reconstructed from the idea text.";
const inferred = (note = DEFAULT_NOTE) => ({
  provenance: { kind: "inference" as const, excerpt_refs: [], assumption_refs: [], basis_note: note },
  confidence: { level: "medium" as const, justification: note },
});

interface Env {
  gw: ModelGateway;
}

/** Common inputs for every GENESIS call: the idea, the project context and the team. */
function intake(slice: Slice) {
  const idea = slice.ofType("Idea").at(-1);
  const ctxEntity = slice.ofType("ProjectContext")[0] ?? null;
  const team = slice.ofType("TeamMember").map((t) => t.payload);
  const ctx = (ctxEntity?.payload ?? null) as ProjectContextView | null;
  const text = [
    `The idea, in the user's words:\n"""\n${(idea?.payload.raw_text as string | undefined) ?? "(none)"}\n"""`,
    projectContextBlock(ctx),
    team.length ? `Team: ${JSON.stringify(team)}` : "Team: not described.",
  ].join("\n\n");
  return { idea, ctxEntity, text };
}

function meta(ctx: TaskContext, promptVersion: string) {
  return { projectId: ctx.job.project_id, engine: "GENESIS", task: ctx.job.task, jobId: ctx.job.id, promptVersion };
}

function producedBy(promptVersion: string, modelId: string | undefined) {
  return { producedBy: { prompt_version: promptVersion, model_id: modelId ?? null } };
}

/** Runs a task body and turns gateway failures into the right outcome (Workflow Spec 7). */
async function guarded(body: () => Promise<TaskOutcome>): Promise<TaskOutcome> {
  try {
    return await body();
  } catch (err) {
    if (err instanceof GatewayError) {
      if (err.kind === "budget_exceeded") return { status: "paused_budget", message: err.message };
      if (err.kind === "too_large" || err.kind === "rejected") return fail(err.message, false);
      return fail(err.message, true);
    }
    throw err;
  }
}

/**
 * Numbers the user never wrote (an accuracy, a latency, a user count) are guesses. Code enforces
 * the house rule "never invent statistics" (Engine Contracts 1.4): such an item rests on an
 * Assumption that says so, instead of passing as an inference.
 */
export function inventedNumbers(text: string, source: string): string[] {
  const have = new Set(source.match(/\d+(?:[.,]\d+)?/g) ?? []);
  return [...new Set((text.match(/\d+(?:[.,]\d+)?/g) ?? []).filter((n) => !have.has(n)))];
}

/** Adds an Assumption for invented figures and makes the item rest on it. */
function guardFigures(ops: Op[], refs: RefMap, source: string, _itemRef: string, type: string, text: string, prov: { provenance: { kind: string; assumption_refs: string[]; basis_note: string | null } }) {
  const nums = inventedNumbers(text, source);
  if (!nums.length || prov.provenance.kind === "user_stated") return prov;
  const aref = refs.add(null);
  ops.push({ op: "create", temp_ref: aref, type: "Assumption",
    payload: { statement: `The figure${nums.length > 1 ? "s" : ""} ${nums.join(", ")} in this ${type === "NonFunctionalRequirement" ? "requirement" : type.toLowerCase()} ${nums.length > 1 ? "are" : "is"} VISION's estimate, not stated by the user: "${text.slice(0, 250)}"`.slice(0, 400), origin: "inferred_by_genesis", status: "unverified", validation_note: null, impact_if_wrong: "medium" },
    ...inferred("A number the user did not give.") });
  return { ...prov, provenance: { ...prov.provenance, kind: "assumption", assumption_refs: [...prov.provenance.assumption_refs, aref] } };
}

function isLive(e: StoredEntity) {
  return e.status === "proposed" || e.status === "stale";
}

// ---------------------------------------------------------------- classify

async function classify(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const slice = await buildSlice(ctx.db, ctx.job.project_id, ["Idea", "ProjectContext", "TeamMember", "Assumption"]);
  const { ctxEntity, text } = intake(slice);
  if (!ctxEntity) return fail("the project context is missing", false);
  const p = PROMPTS.classify;
  const { data, calls } = await callStructured(env.gw, {
    tier: "R", schemaName: "classify", schema: ClassifyOut, system: SYSTEM,
    user: `${text}\n\n${p.task}\nAllowed project types: web_app, mobile_app, backend_api, desktop_cli, data_system, classical_ml, deep_learning, llm_app.`,
    maxOutputTokens: 1500, reasoningEffort: "low", meta: meta(ctx, p.version), signal: ctx.signal, onWait: ctx.extendDeadline,
  });
  if (!data.is_english) {
    return { status: "needs_user", message: "VISION works in English in this version. Please describe your idea in English; it will not be translated." };
  }
  const cur = ctxEntity.payload;
  const edited = new Set(ctxEntity.user_edited_fields);
  const keep = (field: string, value: unknown) => (edited.has(field) || (cur[field] !== null && field !== "project_types" && field !== "enabled_packs") ? cur[field] : value);
  const payload = {
    ...cur,
    name: keep("name", data.name),
    one_line: keep("one_line", data.one_line),
    project_types: keep("project_types", data.project_types),
    enabled_packs: keep("enabled_packs", data.ml_needed ? ["software", "ml_data"] : ["software"]),
  };
  const ops: Op[] = [{ op: "update", id: ctxEntity.key, base_version: ctxEntity.version, payload, ...inferred("Classified from the idea text.") }];
  ops.push(...withdrawEarlier(slice, [p.version], "Replaced by a new classification."));
  ops.push({
    op: "create", temp_ref: "new:1", type: "Assumption",
    payload: { statement: `${data.ml_needed ? "Machine learning is needed" : "Machine learning is not needed"}: ${data.ml_rationale}`.slice(0, 400), origin: "inferred_by_genesis", status: "unverified", validation_note: null, impact_if_wrong: "high" },
    ...inferred("The ML-needed check (D8)."),
  });
  const questions = [
    ...data.other_ideas.map((o) => `Your idea also seems to contain a separate project: "${o}". VISION will plan the main one. Should this be planned separately instead?`),
    ...data.out_of_domain_parts.map((o) => `"${o}" is outside software and ML. VISION will treat it as an external part it does not design. Is that right?`),
  ].map((q) => ({ question: q.slice(0, 400), severity: "affects_section", about: [], target_checkpoint: 1, route: "checkpoint" }));
  const r = await submitInBatches(ctxWith(ctx, p.version, calls.at(-1)?.modelId), "GENESIS", ops, { open_questions: questions });
  return r.ok ? ok : fail(describeRejection(r.result), false);
}

/** A task context whose submissions carry the prompt version and model (provenance, D10). */
function ctxWith(ctx: TaskContext, promptVersion: string, modelId: string | undefined): TaskContext {
  return { ...ctx, submit: (proposal, opts) => ctx.submit(proposal, { ...opts, ...producedBy(promptVersion, modelId) }) };
}

// ---------------------------------------------------------------- reconstruct

/**
 * Before reconstructing again (a revise at CP1, or a retried task), GENESIS withdraws its own
 * earlier, unconfirmed reconstruction. Confirmed items stay and are given to the model as fixed.
 */
function withdrawEarlier(slice: Slice, promptVersions: readonly string[], reason: string): Op[] {
  return slice.entities
    .filter((e) => e.creator === "GENESIS" && isLive(e) && promptVersions.includes(e.produced_by.prompt_version ?? ""))
    .filter((e) => e.type !== "OpenQuestion")
    .map((e) => ({ op: "retire", id: e.key, to: "rejected", replacement: null, reason }));
}

/** The prompts whose output a reconstruction replaces. */
const RECONSTRUCT_PROMPTS = [PROMPTS.intent.version, PROMPTS.requirements.version, PROMPTS.sketch.version];

function answeredQuestions(slice: Slice): string {
  const answered = slice.ofType("OpenQuestion").filter((q) => q.payload.state === "answered" && q.payload.target_checkpoint === 1);
  if (!answered.length) return "";
  return `\n\nThe user's answers to earlier questions:\n${answered.map((q) => `- ${splitQuestion(q.payload.question as string).question} → ${q.payload.resolution}`).join("\n")}`;
}

function confirmedBlock(slice: Slice): string {
  const confirmed = slice.entities.filter((e) => RECONSTRUCTION_TYPES.includes(e.type) && e.status === "confirmed");
  return confirmed.length ? `\n\nItems the user has confirmed (keep them; refer to them by key):\n${serialize(confirmed)}` : "";
}

async function reconstruct(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const projectId = ctx.job.project_id;
  let slice = await buildSlice(ctx.db, projectId, READS);
  const { text } = intake(slice);
  const withdraw = withdrawEarlier(slice, RECONSTRUCT_PROMPTS, "Replaced by a new reconstruction.");
  if (withdraw.length) {
    const r = await submitInBatches(ctx, "GENESIS", withdraw);
    if (!r.ok) return fail(describeRejection(r.result), false);
    slice = await buildSlice(ctx.db, projectId, READS);
  }
  const context = `${text}${confirmedBlock(slice)}${answeredQuestions(slice)}`;

  // Call 2a: intent.
  const pa = PROMPTS.intent;
  const a = await callStructured(env.gw, {
    tier: "R", schemaName: "intent", schema: IntentOut, system: SYSTEM, user: `${context}\n\n${pa.task}`,
    maxOutputTokens: 3500, reasoningEffort: "low", meta: meta(ctx, pa.version), signal: ctx.signal, onWait: ctx.extendDeadline,
  });
  const refsA = new RefMap(new Set(slice.byKey.keys()));
  const opsA: Op[] = [];
  for (const asm of a.data.assumptions) {
    opsA.push({ op: "create", temp_ref: refsA.add(asm.id), type: "Assumption",
      payload: { statement: asm.statement, origin: "inferred_by_genesis", status: "unverified", validation_note: null, impact_if_wrong: asm.impact_if_wrong },
      ...inferred("Assumed to fill a gap in the idea.") });
  }
  const confirmedProblem = slice.ofType("Problem").find((p) => p.status === "confirmed");
  const problemRef = confirmedProblem?.key ?? refsA.add("P");
  if (!confirmedProblem) {
    const { basis, ...pb } = a.data.problem;
    opsA.push({ op: "create", temp_ref: problemRef, type: "Problem", payload: pb, ...provenanceOf(basis, refsA) });
  }
  const objectiveRefs = new Map<string, string>();
  for (const o of a.data.objectives) {
    const ref = refsA.add(o.id);
    objectiveRefs.set(o.id, ref);
    const prov = guardFigures(opsA, refsA, text, ref, "Objective", o.statement, provenanceOf(o.basis, refsA));
    opsA.push({ op: "create", temp_ref: ref, type: "Objective", payload: { statement: o.statement, priority: o.priority }, ...prov });
    opsA.push({ op: "link", link_type: "addresses", from: ref, to: problemRef });
  }
  for (const u of a.data.personas) {
    const { id: localId, basis, ...payload } = u;
    opsA.push({ op: "create", temp_ref: refsA.add(localId), type: "UserPersona", payload, ...provenanceOf(basis, refsA) });
  }
  for (const oc of a.data.outcomes) {
    const obj = objectiveRefs.get(oc.objective_id) ?? refsA.resolve(oc.objective_id);
    const ref = refsA.add(null);
    const { objective_id: _o, basis, ...payload } = oc;
    const prov = guardFigures(opsA, refsA, text, ref, "Outcome", [oc.description, oc.indicator, oc.target ?? ""].join(" "), provenanceOf(basis, refsA));
    opsA.push({ op: "create", temp_ref: ref, type: "Outcome", payload, ...prov });
    if (obj) opsA.push({ op: "link", link_type: "measured_by", from: obj, to: ref });
  }
  for (const c of a.data.constraints) {
    const { basis, ...payload } = c;
    opsA.push({ op: "create", temp_ref: refsA.add(null), type: "Constraint", payload, ...provenanceOf(basis, refsA) });
  }
  const ra = await submitInBatches(ctxWith(ctx, pa.version, a.calls.at(-1)?.modelId), "GENESIS", opsA);
  if (!ra.ok) return fail(describeRejection(ra.result), false);
  await ctx.progress(1, 3, "problem, objectives and users written");

  // Call 2b: requirements, against the committed intent.
  slice = await buildSlice(ctx.db, projectId, READS);
  const intentBlock = serialize(slice.entities.filter((e) => ["Problem", "Objective", "UserPersona", "Constraint", "Assumption"].includes(e.type)));
  const pb = PROMPTS.requirements;
  const b = await callStructured(env.gw, {
    tier: "R", schemaName: "requirements", schema: RequirementsOut, system: SYSTEM,
    user: `${text}${answeredQuestions(slice)}\n\nThe reconstruction so far:\n${intentBlock}\n\n${pb.task}`,
    maxOutputTokens: 4000, reasoningEffort: "low", meta: meta(ctx, pb.version), signal: ctx.signal, onWait: ctx.extendDeadline,
  });
  const refsB = new RefMap(new Set(slice.byKey.keys()));
  const opsB: Op[] = [];
  for (const f of b.data.features) {
    const fref = refsB.add(f.id);
    opsB.push({ op: "create", temp_ref: fref, type: "Feature", payload: { name: f.name, description: f.description, priority: f.priority }, ...inferred() });
    for (const r of f.requirements) {
      const rref = refsB.add(null);
      const { objective_ids, persona_ids, basis, ...payload } = r;
      opsB.push({ op: "create", temp_ref: rref, type: "FunctionalRequirement", payload, ...provenanceOf(basis, refsB) });
      opsB.push({ op: "link", link_type: "part_of", from: rref, to: fref });
      for (const o of refsB.resolveAll(objective_ids)) if (slice.byKey.get(o)?.type === "Objective") opsB.push({ op: "link", link_type: "derives_from", from: rref, to: o });
      for (const u of refsB.resolveAll(persona_ids)) if (slice.byKey.get(u)?.type === "UserPersona") opsB.push({ op: "link", link_type: "serves", from: rref, to: u });
    }
  }
  for (const n of b.data.nfrs) {
    const ref = refsB.add(null);
    const { objective_ids, basis, ...rest } = n;
    const prov = guardFigures(opsB, refsB, text, ref, "NonFunctionalRequirement", [n.statement, n.metric ?? ""].join(" "), provenanceOf(basis, refsB));
    opsB.push({ op: "create", temp_ref: ref, type: "NonFunctionalRequirement", payload: { ...rest, target: null }, ...prov });
    for (const o of refsB.resolveAll(objective_ids)) if (slice.byKey.get(o)?.type === "Objective") opsB.push({ op: "link", link_type: "derives_from", from: ref, to: o });
  }
  const rb = await submitInBatches(ctxWith(ctx, pb.version, b.calls.at(-1)?.modelId), "GENESIS", opsB);
  if (!rb.ok) return fail(describeRejection(rb.result), false);
  await ctx.progress(2, 3, "features and requirements written");

  // Call 2c: the outside-in sketch.
  slice = await buildSlice(ctx.db, projectId, READS);
  const reqBlock = serialize(slice.entities.filter((e) => ["UserPersona", "Feature", "FunctionalRequirement"].includes(e.type)));
  const pc = PROMPTS.sketch;
  const c = await callStructured(env.gw, {
    tier: "R", schemaName: "sketch", schema: SketchOut, system: SYSTEM,
    user: `${text}\n\nUsers, features and requirements:\n${reqBlock}\n\n${pc.task}`,
    maxOutputTokens: 3000, reasoningEffort: "low", meta: meta(ctx, pc.version), signal: ctx.signal, onWait: ctx.extendDeadline,
  });
  const refsC = new RefMap(new Set(slice.byKey.keys()));
  const opsC: Op[] = [];
  for (const i of c.data.inputs) {
    const { id: localId, ...payload } = i;
    opsC.push({ op: "create", temp_ref: refsC.add(localId), type: "SystemInput", payload, ...inferred() });
  }
  for (const o of c.data.outputs) {
    const { id: localId, persona_ids, ...payload } = o;
    const delivered_to = refsC.resolveAll(persona_ids).filter((k) => slice.byKey.get(k)?.type === "UserPersona");
    opsC.push({ op: "create", temp_ref: refsC.add(localId), type: "SystemOutput", payload: { ...payload, delivered_to }, ...inferred() });
  }
  const isIO = new Set(opsC.map((o) => o.temp_ref as string));
  const outputsOnly = new Set(opsC.filter((o) => o.type === "SystemOutput").map((o) => o.temp_ref as string));
  for (const st of c.data.steps) {
    const consumes = refsC.resolveAll(st.consumes).filter((r) => isIO.has(r));
    const produces = refsC.resolveAll(st.produces).filter((r) => outputsOnly.has(r));
    const ref = refsC.add(st.id);
    if (!consumes.length || !produces.length) continue; // a step with no real inputs or outputs is dropped, not guessed
    opsC.push({ op: "create", temp_ref: ref, type: "ProcessingStep", payload: { name: st.name, description: st.description, consumes, produces, uses_ml: st.uses_ml }, ...inferred() });
  }
  const steps = new Set(opsC.filter((o) => o.type === "ProcessingStep").map((o) => o.temp_ref as string));
  const blockRefs = c.data.blocks.map((bl) => refsC.add(bl.id));
  c.data.blocks.forEach((bl, i) => {
    const connects_to = refsC.resolveAll(bl.connects_to).filter((r) => blockRefs.includes(r) && r !== blockRefs[i]);
    opsC.push({ op: "create", temp_ref: blockRefs[i]!, type: "ConceptualBlock", payload: { name: bl.name, role: bl.role, connects_to }, ...inferred() });
    for (const s of refsC.resolveAll(bl.performs).filter((r) => steps.has(r))) opsC.push({ op: "link", link_type: "performs", from: blockRefs[i]!, to: s });
  });
  const rc = await submitInBatches(ctxWith(ctx, pc.version, c.calls.at(-1)?.modelId), "GENESIS", opsC);
  if (!rc.ok) return fail(describeRejection(rc.result), false);
  await ctx.progress(3, 3, "system sketch written");
  return ok;
}

// ---------------------------------------------------------------- select questions

/** Deterministic ranking (Engine Contracts 3, step 3): impact if wrong × (1 + entities that depend on it). */
export function rankQuestions(
  candidates: readonly { question: string; about: string[]; impact_if_wrong: "low" | "medium" | "high" }[],
  slice: Pick<Slice, "byKey" | "relations" | "entities">,
): { index: number; score: number; about: string[] }[] {
  const dependents = (key: string) =>
    slice.relations.filter((r) => r.from_key === key || r.to_key === key).length +
    slice.entities.filter((e) => e.provenance.assumption_refs.includes(key)).length;
  const seen = new Set<string>();
  return candidates
    .map((c, index) => {
      const about = [...new Set(c.about.map(normalizeKeys))].filter((k) => slice.byKey.has(k));
      return { index, about, score: IMPACT_WEIGHT[c.impact_if_wrong] * (1 + about.reduce((s, k) => s + dependents(k), 0)), q: c.question.trim().toLowerCase() };
    })
    .filter((c) => c.about.length > 0 && !seen.has(c.q) && (seen.add(c.q), true))
    .sort((x, y) => y.score - x.score || x.index - y.index)
    .slice(0, MAX_QUESTIONS)
    .map(({ index, score, about }) => ({ index, score, about }));
}

async function selectQuestions(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const slice = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const { text } = intake(slice);
  const recon = slice.entities.filter((e) => RECONSTRUCTION_TYPES.includes(e.type));
  const p = PROMPTS.questions;
  const { data, calls } = await callStructured(env.gw, {
    tier: "R", schemaName: "questions", schema: QuestionsOut, system: SYSTEM,
    user: `${text}\n\nThe reconstruction:\n${serializeBrief(recon)}\n\n${p.task}`,
    maxOutputTokens: 2500, reasoningEffort: "low", meta: meta(ctx, p.version), signal: ctx.signal, onWait: ctx.extendDeadline,
  });
  const ranked = rankQuestions(data.candidates, slice);
  // Earlier questions from this task (a re-run) are withdrawn; the user's answers are never touched.
  const earlier: Op[] = slice.ofType("OpenQuestion")
    .filter((q) => q.creator === "GENESIS" && q.status === "proposed" && q.payload.state === "open" && (q.payload.question as string).includes(ASSUME_MARKER))
    .map((q) => ({ op: "retire", id: q.key, to: "rejected", replacement: null, reason: "Replaced by a new question round." }));
  const severity = { high: "affects_verdict", medium: "affects_section", low: "informational" } as const;
  const questions = ranked.map(({ index, about }) => {
    const c = data.candidates[index]!;
    const head = c.question.slice(0, 400 - ASSUME_MARKER.length - 40);
    return {
      question: `${head}${ASSUME_MARKER}${c.if_assumed}`.slice(0, 400),
      severity: severity[c.impact_if_wrong], about, target_checkpoint: 1, route: "checkpoint",
    };
  });
  const r = await submitInBatches(ctxWith(ctx, p.version, calls.at(-1)?.modelId), "GENESIS", earlier, { open_questions: questions });
  return r.ok ? ok : fail(describeRejection(r.result), false);
}

// ---------------------------------------------------------------- apply answers

async function applyAnswers(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const slice = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const answered = slice.ofType("OpenQuestion").filter((q) => q.payload.state === "answered" && q.payload.target_checkpoint === 1);
  if (!answered.length) return ok;
  const ops: Op[] = [];
  let n = 1;
  // "Let VISION assume" needs no model: the stated assumption is recorded as the user's choice.
  for (const q of answered.filter((q) => q.payload.resolution === LET_VISION_ASSUME)) {
    const { ifAssumed, question } = splitQuestion(q.payload.question as string);
    ops.push({ op: "create", temp_ref: `new:${n++}`, type: "Assumption",
      payload: { statement: (ifAssumed ?? `VISION decides: ${question}`).slice(0, 400), origin: "user_let_vision_assume", status: "unverified", validation_note: null, impact_if_wrong: q.payload.severity === "affects_verdict" ? "high" : "medium" },
      provenance: { kind: "user_stated", excerpt_refs: [], assumption_refs: [], basis_note: `The user let VISION assume this (${q.key}).` },
      confidence: { level: "medium", justification: "Chosen by the user at Checkpoint 1." } });
  }
  const real = answered.filter((q) => q.payload.resolution !== LET_VISION_ASSUME);
  if (real.length) {
    const aboutKeys = [...new Set(real.flatMap((q) => q.payload.about as string[]))];
    const updatable = aboutKeys
      .map((k) => slice.byKey.get(k))
      .filter((e): e is StoredEntity => !!e && e.creator === "GENESIS" && RECONSTRUCTION_TYPES.includes(e.type) && !!REGISTRY[e.type].payload)
      .slice(0, 8);
    const schema = ApplyOut(updatable.map((e) => ({ key: e.key, type: e.type, schema: REGISTRY[e.type].payload! })));
    const p = PROMPTS.apply;
    const { data, calls } = await callStructured(env.gw, {
      tier: "R", schemaName: "apply", schema, system: SYSTEM,
      user: `${intake(slice).text}\n\nItems that may be updated:\n${serialize(updatable)}\n\nThe user's answers:\n${real.map((q) => `- [${q.key}] ${splitQuestion(q.payload.question as string).question} → ${q.payload.resolution}`).join("\n")}\n\n${p.task}`,
      maxOutputTokens: 3000, reasoningEffort: "low", meta: meta(ctx, p.version), signal: ctx.signal, onWait: ctx.extendDeadline,
    });
    for (const u of data.updates as { key: string; payload: Record<string, unknown>; reason: string }[]) {
      const e = slice.byKey.get(u.key)!;
      // Fields another writer owns keep their current value (R2).
      const payload = { ...u.payload };
      for (const f of Object.keys(REGISTRY[e.type].ownership.fields)) payload[f] = e.payload[f];
      const prov = { provenance: { kind: "user_stated" as const, excerpt_refs: [], assumption_refs: e.provenance.assumption_refs, basis_note: u.reason }, confidence: { level: "high" as const, justification: "Follows from the user's answer." } };
      if (e.status === "confirmed" || e.user_edited_fields.length) ops.push({ op: "suggest", id: e.key, base_version: e.version, payload, reason: u.reason });
      else ops.push({ op: "update", id: e.key, base_version: e.version, payload, ...prov });
    }
    for (const a of data.new_assumptions) {
      ops.push({ op: "create", temp_ref: `new:${n++}`, type: "Assumption",
        payload: { statement: a.statement, origin: "inferred_by_genesis", status: "unverified", validation_note: null, impact_if_wrong: a.impact_if_wrong },
        ...inferred(`Revealed by the answer to ${a.from_question}.`) });
    }
    for (const c of data.new_constraints) {
      const { from_question, ...payload } = c;
      ops.push({ op: "create", temp_ref: `new:${n++}`, type: "Constraint", payload,
        provenance: { kind: "user_stated", excerpt_refs: [], assumption_refs: [], basis_note: `Stated in the answer to ${from_question}.` },
        confidence: { level: "high", justification: "Stated by the user." } });
    }
    const r = await submitInBatches(ctxWith(ctx, p.version, calls.at(-1)?.modelId), "GENESIS", ops);
    return r.ok ? ok : fail(describeRejection(r.result), false);
  }
  const r = await submitInBatches(ctx, "GENESIS", ops);
  return r.ok ? ok : fail(describeRejection(r.result), false);
}

// ---------------------------------------------------------------- narratives §1–§6

/** What each narrative call reads: §1–§3 the intent, §4–§6 the users and requirements. */
const NARRATIVE_INPUTS: Record<number, readonly string[]> = {
  1: ["ProjectContext", "Problem", "Objective", "Outcome", "UserPersona", "Feature", "Constraint", "SystemInput", "SystemOutput"],
  4: ["UserPersona", "Feature", "FunctionalRequirement", "NonFunctionalRequirement", "Constraint"],
};

async function narratives(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const slice = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const { text } = intake(slice);
  const recon = slice.entities.filter((e) => RECONSTRUCTION_TYPES.includes(e.type) || e.type === "ProjectContext");
  const p = PROMPTS.narratives;
  for (const sections of [[1, 2, 3], [4, 5, 6]]) {
    const { data, calls } = await callStructured(env.gw, {
      tier: "R", schemaName: "narratives", schema: NarrativesOut, system: SYSTEM,
      user: `${text}\n\nThe confirmed reconstruction:\n${serializeBrief(recon.filter((e) => NARRATIVE_INPUTS[sections[0]!]!.includes(e.type)), [], 240)}\n\n${p.task}\nWrite sections ${sections.join(", ")} only.`,
      maxOutputTokens: 3000, reasoningEffort: "low", meta: meta(ctx, p.version), signal: ctx.signal, onWait: ctx.extendDeadline,
    });
    const ops: Op[] = [];
    let n = 1;
    for (const s of data.sections.filter((x) => sections.includes(x.section))) {
      const text = normalizeKeys(s.text);
      const mentions = [...new Set(s.mentions.map(normalizeKeys))].filter((k) => slice.byKey.has(k));
      const payload = { section: s.section, text, mentions, not_applicable: false, na_justification: null, depth: "basic", gaps_note: null };
      const prov = { provenance: { kind: "derived" as const, excerpt_refs: [], assumption_refs: [], basis_note: "Written from the confirmed reconstruction." }, confidence: { level: "medium" as const, justification: "Summarises confirmed items." } };
      const existing = slice.ofType("SectionNarrative").find((x) => x.payload.section === s.section);
      if (!existing) ops.push({ op: "create", temp_ref: `new:${n++}`, type: "SectionNarrative", payload, ...prov });
      else if (existing.status === "confirmed" || existing.user_edited_fields.length) ops.push({ op: "suggest", id: existing.key, base_version: existing.version, payload, reason: "Refreshed after the reconstruction changed." });
      else ops.push({ op: "update", id: existing.key, base_version: existing.version, payload, ...prov });
    }
    const r = await submitInBatches(ctxWith(ctx, p.version, calls.at(-1)?.modelId), "GENESIS", ops);
    if (!r.ok) return fail(describeRejection(r.result), false);
    await ctx.progress(sections[2]! / 3, 2, `sections ${sections.join(", ")} written`);
  }
  return ok;
}

/**
 * Finalize, step 2 (Workflow Spec 3; E10): GENESIS rewrites §1 from the verdict, the top-level
 * components, the decisions and the roadmap. Staleness propagation is not built yet, so no other
 * narrative is marked stale and §1 is the only one refreshed here.
 */
async function refreshNarratives(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const reads: EntityTypeName[] = [...READS, "FeasibilityVerdict", "Component", "Decision", "TechnologyOption", "Milestone"];
  const slice = await buildSlice(ctx.db, ctx.job.project_id, reads);
  const pl = (e: { payload: unknown }) => e.payload as Record<string, unknown>;
  const name = (k: unknown) => { const e = slice.byKey.get(String(k)); return e ? `${e.key} ${pl(e).name}` : "none"; };
  const verdict = slice.ofType("FeasibilityVerdict")[0];
  const fit = String(slice.ofType("SectionNarrative").find((n) => pl(n).section === 26)?.payload.text ?? "").split("\n")[0]!;
  const recon = slice.entities.filter((e) => ["ProjectContext", "Problem", "Objective", "UserPersona", "Feature"].includes(e.type));
  const user = [
    intake(slice).text,
    `The confirmed reconstruction:\n${serializeBrief(recon, [], 200)}`,
    verdict ? `Feasibility verdict [${verdict.key}]: ${pl(verdict).verdict}. Required changes: ${(pl(verdict).required_changes as string[]).join("; ") || "none"}` : "Feasibility verdict: none.",
    `Components:\n${slice.ofType("Component").map((c) => `[${c.key}] ${pl(c).name}${pl(c).is_external ? " (external)" : ""}: ${String(pl(c).purpose).slice(0, 120)}`).join("\n")}`,
    `Key decisions:\n${slice.ofType("Decision").map((d) => `[${d.key}] ${pl(d).question} Chosen: ${name(pl(d).chosen ?? pl(d).recommended)}${pl(d).chosen ? "" : " (recommended, not yet chosen)"}`).join("\n") || "none"}`,
    `Roadmap:\n${slice.ofType("Milestone").sort((a, b) => Number(pl(a).sequence) - Number(pl(b).sequence)).map((m) => `[${m.key}] ${pl(m).sequence}. ${pl(m).name}${pl(m).demonstrable ? " (demonstrable)" : ""}, target ${pl(m).target_date ?? "not computed"}: ${pl(m).goal}`).join("\n") || "not planned"}`,
    fit ? fit : "Deadline fit: not computed.",
    PROMPTS.overview.task,
  ].join("\n\n");
  const { data, calls } = await callStructured(env.gw, {
    tier: "F", schemaName: "overview", schema: OverviewOut, system: SYSTEM, user,
    maxOutputTokens: 1600, reasoningEffort: "low", meta: meta(ctx, PROMPTS.overview.version), signal: ctx.signal, onWait: ctx.extendDeadline,
  });
  const payload = { section: 1, text: normalizeKeys(data.text), mentions: [...new Set(data.mentions.map(normalizeKeys))].filter((k) => slice.byKey.has(k)), not_applicable: false, na_justification: null, depth: "basic", gaps_note: null };
  const r = await submitInBatches(ctxWith(ctx, PROMPTS.overview.version, calls.at(-1)?.modelId), "GENESIS",
    [narrativeOp(slice.ofType("SectionNarrative").find((x) => pl(x).section === 1), payload, "new:1", "Rewritten at Finalize from the verdict, the design and the roadmap.")]);
  if (!r.ok) return fail(describeRejection(r.result), false);
  await ctx.progress(1, 1, "section 1 rewritten from the finished blueprint · no other narrative is marked stale");
  return ok;
}

// ---------------------------------------------------------------- registry

export function genesisHandlers(gw: ModelGateway): HandlerRegistry {
  const env = { gw };
  const h = (fn: (env: Env, ctx: TaskContext) => Promise<TaskOutcome>) => ({ version: GENESIS_VERSION, run: (ctx: TaskContext) => guarded(() => fn(env, ctx)) });
  return {
    "GENESIS.classify": h(classify),
    "GENESIS.reconstruct": h(reconstruct),
    "GENESIS.select_questions": h(selectQuestions),
    "GENESIS.apply_answers": h(applyAnswers),
    "GENESIS.narratives": h(narratives),
    "GENESIS.refresh_overview": h(refreshNarratives),
  };
}

export type { Basis };
