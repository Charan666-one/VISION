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
import { ConceptsOut, MAX_CONCEPTS, PrerequisitesOut } from "./schemas";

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

export function cognitoHandlers(gw: ModelGateway): HandlerRegistry {
  const env = { gw };
  return {
    "COGNITO.concepts_and_prerequisites": { version: COGNITO_VERSION, run: (ctx) => guarded(() => conceptsAndPrerequisites(env, ctx)) },
    "COGNITO.link_resources": { version: COGNITO_VERSION, run: (ctx) => guarded(() => linkResources(ctx)) },
  };
}
