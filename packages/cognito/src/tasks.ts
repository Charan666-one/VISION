import type { HandlerRegistry, TaskContext, TaskOutcome } from "@vision/core";
import {
  RefMap,
  buildSlice,
  callStructured,
  describeRejection,
  fail,
  guarded,
  narrativeOp,
  normalizeKeys,
  ok,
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
import { COGNITO_VERSION, PROMPTS, SYSTEM } from "./prompts";
import { ConceptsOut, MAX_CONCEPTS, PrerequisitesOut, RefreshOut } from "./schemas";

/**
 * COGNITO (Engine Contracts 4): the concepts the requirements depend on, explained at the
 * project's skill level; a glossary; the skills the team needs, with honest gaps; §7–§8.
 */

const OWN: readonly EntityTypeName[] = ["Concept", "Prerequisite", "GlossaryTerm"];
const READS: readonly EntityTypeName[] = [
  "ProjectContext", "TeamMember", "Problem", "Feature", "FunctionalRequirement", "NonFunctionalRequirement",
  "SectionNarrative", "OpenQuestion", ...OWN,
];
const MY_PROMPTS: string[] = [PROMPTS.concepts.version, PROMPTS.prerequisites.version];

interface Env {
  gw: ModelGateway;
}

function context(slice: Slice): string {
  const ctx = (slice.ofType("ProjectContext")[0]?.payload ?? null) as ProjectContextView | null;
  const team = slice.ofType("TeamMember").map((t) => t.payload as { name_or_role: string; skills: string[] });
  const frs = slice.ofType("FunctionalRequirement").filter((f) => f.payload.priority !== "wont");
  return [
    projectContextBlock(ctx),
    `The user's skill level is "${ctx?.skill_level ?? "intermediate"}": write every explanation for that level.`,
    team.length ? `Team members and their skills:\n${team.map((t) => `- ${t.name_or_role}: ${t.skills.join(", ") || "no skills listed"}`).join("\n")}` : "Team members and their skills: not described.",
    `The confirmed problem, features and requirements:\n${serializeBrief([...slice.ofType("Problem"), ...slice.ofType("Feature"), ...frs, ...slice.ofType("NonFunctionalRequirement")], [], 220)}`,
  ].join("\n\n");
}

/** On a retry or a re-run, COGNITO replaces its own earlier, unconfirmed output. */
function withdrawEarlier(slice: Slice): Op[] {
  return slice.entities
    .filter((e) => e.creator === "COGNITO" && OWN.includes(e.type) && (e.status === "proposed" || e.status === "stale"))
    .filter((e) => MY_PROMPTS.includes(e.produced_by.prompt_version ?? ""))
    .map((e) => ({ op: "retire", id: e.key, to: "rejected", replacement: null, reason: "Replaced by a new knowledge analysis." }));
}

const inference = (note: string, level: "low" | "medium" | "high") => ({
  provenance: { kind: "inference" as const, excerpt_refs: [], assumption_refs: [], basis_note: note },
  confidence: { level, justification: note.slice(0, 300) },
});

/** Engine Contracts 4: "yes" or "partly" or "no" only with a team member's listed skill behind it. */
export function teamJudgement(claim: "yes" | "partly" | "no" | "unknown", supporting: string | null, teamSkills: readonly string[]): "yes" | "partly" | "no" | "unknown" {
  if (claim === "unknown") return "unknown";
  if (!supporting) return "unknown";
  const s = supporting.trim().toLowerCase();
  return teamSkills.some((t) => t.trim().toLowerCase() === s) ? claim : "unknown";
}

async function conceptsAndPrerequisites(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const projectId = ctx.job.project_id;
  let slice = await buildSlice(ctx.db, projectId, READS);
  const withdraw = withdrawEarlier(slice);
  if (withdraw.length) {
    const r = await submitInBatches(ctx, "COGNITO", withdraw);
    if (!r.ok) return fail(describeRejection(r.result), false);
    slice = await buildSlice(ctx.db, projectId, READS);
  }
  if (!slice.ofType("FunctionalRequirement").length) return fail("there are no requirements to analyse", false);
  const base = context(slice);
  const frKeys = new Set(slice.ofType("FunctionalRequirement").map((f) => f.key));

  // ---- call 1: concepts and glossary
  const pc = PROMPTS.concepts;
  const c = await callStructured(env.gw, {
    tier: "R", schemaName: "concepts", schema: ConceptsOut, system: SYSTEM, user: `${base}\n\n${pc.task}`,
    maxOutputTokens: 3500, reasoningEffort: "low", meta: taskMeta(ctx, "COGNITO", pc.version), signal: ctx.signal, onWait: ctx.extendDeadline,
  });
  const refs = new RefMap(new Set(slice.entities.map((e) => e.key)));
  const ops: Op[] = [];
  const conceptNames = new Set<string>();
  for (const cpt of c.data.concepts.slice(0, MAX_CONCEPTS)) {
    const reqs = [...new Set(cpt.required_by.map(normalizeKeys))].filter((k) => frKeys.has(k));
    // Quality check: every concept is required by at least one requirement.
    if (!reqs.length || conceptNames.has(cpt.name.toLowerCase())) continue;
    conceptNames.add(cpt.name.toLowerCase());
    const ref = refs.add(null);
    const { basis, required_by: _r, ...payload } = cpt;
    ops.push({ op: "create", temp_ref: ref, type: "Concept", payload, ...inference(basis.note, basis.confidence === "high" ? "medium" : basis.confidence) });
    for (const fr of reqs) ops.push({ op: "link", link_type: "requires_knowledge", from: fr, to: ref });
  }
  const terms = new Set<string>();
  for (const g of c.data.glossary) {
    const t = g.term.toLowerCase();
    if (terms.has(t) || conceptNames.has(t)) continue;
    terms.add(t);
    ops.push({ op: "create", temp_ref: refs.add(null), type: "GlossaryTerm", payload: g, ...inference("A term used in this project's requirements or explanations.", "high") });
  }
  const r1 = await submitInBatches(withProducedBy(ctx, pc.version, c.calls.at(-1)?.modelId), "COGNITO", ops);
  if (!r1.ok) return fail(describeRejection(r1.result), false);
  await ctx.progress(1, 2, `${conceptNames.size} concepts · ${terms.size} glossary terms`);

  // ---- call 2: prerequisites and narratives §7–§8
  slice = await buildSlice(ctx.db, projectId, READS);
  const concepts = slice.ofType("Concept");
  const conceptFrs = new Map(concepts.map((k) => [k.key, slice.relations.filter((r) => r.link_type === "requires_knowledge" && r.to_key === k.key).map((r) => r.from_key)]));
  const teamSkills = slice.ofType("TeamMember").flatMap((t) => t.payload.skills as string[]);
  const pp = PROMPTS.prerequisites;
  const p = await callStructured(env.gw, {
    tier: "R", schemaName: "prerequisites", schema: PrerequisitesOut, system: SYSTEM,
    user: `${base}\n\nThe concepts (already recorded):\n${serializeBrief(concepts, [], 160)}\n\n${pp.task}`,
    maxOutputTokens: 3500, reasoningEffort: "low", meta: taskMeta(ctx, "COGNITO", pp.version), signal: ctx.signal, onWait: ctx.extendDeadline,
  });
  const refs2 = new RefMap(new Set(slice.entities.map((e) => e.key)));
  const ops2: Op[] = [];
  const unknown: { ref: string; skill: string }[] = [];
  for (const q of p.data.prerequisites) {
    // Requirements directly, or through the concepts that need the skill (links run from FR only).
    const reqs = [...new Set(q.required_by.map(normalizeKeys).flatMap((k) => (frKeys.has(k) ? [k] : (conceptFrs.get(k) ?? []))))];
    if (!reqs.length) continue;
    const team_has_it = teamJudgement(q.team_has_it, q.supporting_skill, teamSkills);
    const [low, likely, high] = [q.learning_effort.low, q.learning_effort.likely, q.learning_effort.high].sort((a, b) => a - b) as [number, number, number];
    const ref = refs2.add(null);
    const note = team_has_it === "unknown" ? "Whether the team has this skill is not known yet." : `Judged from the team's listed skill "${q.supporting_skill}".`;
    ops2.push({
      op: "create", temp_ref: ref, type: "Prerequisite",
      payload: { skill: q.skill, required_level: q.required_level, team_has_it, learning_effort: { low, likely, high, unit: "hours" }, resources: [] },
      provenance: { kind: "estimate", excerpt_refs: [], assumption_refs: [], basis_note: `${q.basis.note} Learning effort is VISION's estimate. ${note}`.slice(0, 300) },
      confidence: { level: q.basis.confidence === "high" ? "medium" : q.basis.confidence, justification: "Learning effort is an estimate." },
    });
    for (const fr of reqs) ops2.push({ op: "link", link_type: "requires_knowledge", from: fr, to: ref });
    if (team_has_it === "unknown") unknown.push({ ref, skill: q.skill });
  }
  const r2 = await submitInBatches(withProducedBy(ctx, pp.version, p.calls.at(-1)?.modelId), "COGNITO", ops2);
  if (!r2.ok) return fail(describeRejection(r2.result), false);

  // One question for every skill whose presence in the team is unknown (Engine Contracts 4, step 2).
  const after: Op[] = [];
  const existing = slice.ofType("SectionNarrative");
  let n = 1;
  const known = new Set([...slice.entities.map((e) => e.key), ...Object.values(r2.keys)]);
  for (const [section, s] of [[7, p.data.section_7], [8, p.data.section_8]] as const) {
    const mentions = [...new Set(s.mentions.map(normalizeKeys))].filter((k) => known.has(k));
    const payload = { section, text: normalizeKeys(s.text), mentions, not_applicable: false, na_justification: null, depth: "basic", gaps_note: null };
    after.push(narrativeOp(existing.find((x) => x.payload.section === section), payload, `new:${n++}`, "Written from the concepts and prerequisites."));
  }
  const questions = unknown.length
    ? [{
        question: `Which of these skills does your team already have, and at what level? ${unknown.map((u) => u.skill).join("; ")}`.slice(0, 400),
        severity: "affects_verdict",
        about: unknown.map((u) => r2.keys[u.ref]).filter(Boolean).slice(0, 20),
        target_checkpoint: 2,
        route: "checkpoint",
      }]
    : [];
  const r3 = await submitInBatches(withProducedBy(ctx, pp.version, p.calls.at(-1)?.modelId), "COGNITO", after, { open_questions: questions });
  if (!r3.ok) return fail(describeRejection(r3.result), false);
  await ctx.progress(2, 2, `${ops2.filter((o) => o.op === "create").length} prerequisites · sections 7 and 8 written`);
  return ok;
}

/**
 * Validate (E11): attach retrieved learning resources to prerequisites, each with its excerpt.
 * ORACLE does not retrieve learning resources yet (D31), so nothing is attached and the
 * prerequisites keep empty resource lists: never remembered links. No model call.
 */
async function linkResources(ctx: TaskContext): Promise<TaskOutcome> {
  const slice = await buildSlice(ctx.db, ctx.job.project_id, ["Prerequisite"]);
  const n = slice.ofType("Prerequisite").length;
  await ctx.progress(1, 1, n ? `no learning resources were retrieved in this version · ${n} prerequisites keep empty resource lists` : "no prerequisites to link");
  return ok;
}

/** Marks the question about learning time found after QUANTUM's estimate, so a re-run can withdraw it. */
export const LEARNING_NOT_ESTIMATED = "Learning time not in the estimate:";

/** A chosen technology counts as covered when a prerequisite's skill names it (its name before any bracket). */
/** Words that say what kind of thing a technology is, not which one: they never show coverage. */
const GENERIC = new Set(("database databases design mobile app apps application architecture based with framework library service services system engine local cloud data free tier "
  + "rule rules heuristic heuristics api platform native open source the and for built simple custom plan model tool sdk web server storage sync notification notifications push "
  + "basic approach pattern style layer integration extension encryption fixed intervals optional lightweight backend frontend self hosted cross via using plus algorithm algorithms solver").split(" "));
const words = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[\u2010-\u2015]/g, "-").replace(/\be\.g\.,?/g, " ").split(/[^a-z0-9+#-]+/).flatMap((w) => [w, ...w.split("-")]).filter((w) => w.length >= 3 && !GENERIC.has(w));

/**
 * Whether a recorded skill already covers a technology: the same name, or a distinctive word of
 * the name ("Realm", "Firebase", "spaced-repetition") in a skill. Generic words never count.
 */
export function coveredBy(techName: string, skills: readonly string[]): boolean {
  const core = techName.split("(")[0]!.trim().toLowerCase();
  if (core && skills.some((s) => s.toLowerCase().includes(core))) return true;
  const own = new Set(words(techName));
  return own.size > 0 && skills.some((s) => words(s).some((w) => own.has(w)));
}

/** An architecture style or a technique is not a technology to learn (prompt cognito.refresh). */
const STYLE = /\b(monolith\w*|microservices?|serverless|layered|client[- ]server|event[- ]driven|architecture style)\b/i;

/**
 * Finalize (Engine Contracts 4): if Research left no concepts (COGNITO failed there), run the
 * analysis now (Workflow Spec 7, the automatic retry). Otherwise check the chosen technologies
 * against the prerequisites in code, and ask the model only about the ones not covered. New
 * learning time is not in QUANTUM's estimate (which predates it): that is said in an open question.
 */
async function refresh(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const projectId = ctx.job.project_id;
  const reads: EntityTypeName[] = [...READS, "Decision", "TechnologyOption"];
  const slice = await buildSlice(ctx.db, projectId, reads);
  if (!slice.ofType("Concept").length) return conceptsAndPrerequisites(env, ctx);
  const skills = slice.ofType("Prerequisite").map((q) => String(q.payload.skill));
  const chosen = slice.ofType("Decision").map((d) => slice.byKey.get(String(d.payload.chosen ?? d.payload.recommended ?? ""))).filter((t): t is NonNullable<typeof t> => !!t);
  const open = chosen.filter((t) => !(t.payload.category === "other" && STYLE.test(String(t.payload.name))) && !coveredBy(String(t.payload.name), skills));
  if (!open.length) {
    await ctx.progress(1, 1, `nothing to refresh: every chosen technology is covered by a prerequisite`);
    return ok;
  }
  const pr = PROMPTS.refresh;
  const r = await callStructured(env.gw, {
    tier: "F", schemaName: "cognito_refresh", schema: RefreshOut, system: SYSTEM,
    user: `${context(slice)}\n\nPrerequisites already recorded:\n${serializeBrief(slice.ofType("Prerequisite"), [], 160) || "none"}\n\nNot covered yet (chosen technologies):\n${open.map((t) => `[${t.key}] ${t.payload.name} (${t.payload.category})`).join("\n")}\n\n${pr.task}`,
    maxOutputTokens: 1800, reasoningEffort: "low", meta: taskMeta(ctx, "COGNITO", pr.version), signal: ctx.signal, onWait: ctx.extendDeadline,
  });
  const teamSkills = slice.ofType("TeamMember").flatMap((t) => t.payload.skills as string[]);
  const openKeys = new Set(open.map((t) => t.key));
  const refs = new RefMap(new Set(slice.entities.map((e) => e.key)));
  const ops: Op[] = slice.ofType("OpenQuestion")
    .filter((q) => q.creator === "COGNITO" && String(q.payload.question).startsWith(LEARNING_NOT_ESTIMATED) && q.payload.state === "open")
    .map((q) => ({ op: "retire", id: q.key, to: "rejected", replacement: null, reason: "Replaced by a new refresh." }));
  const added: { skill: string; low: number; high: number }[] = [];
  for (const q of r.data.prerequisites.slice(0, 4)) {
    const tec = normalizeKeys(q.for_technology.trim());
    if (!openKeys.has(tec) || coveredBy(q.skill, skills) || added.some((a) => a.skill.toLowerCase() === q.skill.toLowerCase())) continue;
    const [low, likely, high] = [q.learning_effort.low, q.learning_effort.likely, q.learning_effort.high].sort((a, b) => a - b) as [number, number, number];
    const team_has_it = teamJudgement(q.team_has_it, q.supporting_skill, teamSkills);
    const ref = refs.add(null);
    ops.push({
      op: "create", temp_ref: ref, type: "Prerequisite",
      payload: { skill: q.skill, required_level: q.required_level, team_has_it, learning_effort: { low, likely, high, unit: "hours" }, resources: [] },
      provenance: { kind: "estimate", excerpt_refs: [], assumption_refs: [], basis_note: `Needed for the chosen technology ${tec}. Learning effort is VISION's estimate.` },
      confidence: { level: "medium", justification: "Learning effort is an estimate." },
    });
    ops.push({ op: "link", link_type: "requires_knowledge", from: tec, to: ref });
    added.push({ skill: q.skill, low, high });
  }
  if (!added.length) {
    await ctx.progress(1, 1, `no new prerequisites: ${open.length} chosen technolog${open.length > 1 ? "ies need" : "y needs"} no new skill`);
    return ok;
  }
  const lo = added.reduce((a, x) => a + x.low, 0);
  const hi = added.reduce((a, x) => a + x.high, 0);
  const ctxE = slice.ofType("ProjectContext")[0];
  const questions = [{
    question: `${LEARNING_NOT_ESTIMATED} the technology decisions add ${added.map((a) => a.skill).join("; ")} (about ${lo}–${hi} h of learning). QUANTUM's effort estimate and the roadmap predate this. Should the plan make room for it?`.slice(0, 400),
    severity: "affects_section", about: ctxE ? [ctxE.key] : [], target_checkpoint: null, route: "checkpoint",
  }];
  const r1 = await submitInBatches(withProducedBy(ctx, pr.version, r.calls.at(-1)?.modelId), "COGNITO", ops, { open_questions: questions });
  if (!r1.ok) return fail(describeRejection(r1.result), false);
  if (r.data.section_8) {
    // The model writes only a paragraph about the new prerequisites; it is added to §8, so nothing
    // already there is lost.
    const after = await buildSlice(ctx.db, projectId, reads);
    const known = new Set(after.entities.map((e) => e.key));
    const old = after.ofType("SectionNarrative").find((x) => x.payload.section === 8)?.payload as { text?: string; mentions?: string[] } | undefined;
    const para = normalizeKeys(r.data.section_8.text).trim();
    const text = old?.text ? `${old.text.trim()}\n\n${para}` : para;
    const payload = { section: 8, text: text.slice(0, 6000), mentions: [...new Set([...(old?.mentions ?? []), ...r.data.section_8.mentions.map(normalizeKeys)])].filter((k) => known.has(k)).slice(0, 100), not_applicable: false, na_justification: null, depth: "basic", gaps_note: null };
    const r2 = await submitInBatches(withProducedBy(ctx, pr.version, r.calls.at(-1)?.modelId), "COGNITO",
      [narrativeOp(after.ofType("SectionNarrative").find((x) => x.payload.section === 8), payload, "new:1", "Refreshed after the technology decisions.")]);
    if (!r2.ok) return fail(describeRejection(r2.result), false);
  }
  await ctx.progress(1, 1, `${added.length} prerequisite${added.length > 1 ? "s" : ""} added for chosen technologies${r.data.section_8 ? " · section 8 refreshed" : ""}`);
  return ok;
}

export function cognitoHandlers(gw: ModelGateway): HandlerRegistry {
  const env = { gw };
  return {
    "COGNITO.concepts_and_prerequisites": { version: COGNITO_VERSION, run: (ctx) => guarded(() => conceptsAndPrerequisites(env, ctx)) },
    "COGNITO.link_resources": { version: COGNITO_VERSION, run: (ctx) => guarded(() => linkResources(ctx)) },
    "COGNITO.refresh": { version: COGNITO_VERSION, run: (ctx) => guarded(() => refresh(env, ctx)) },
  };
}
