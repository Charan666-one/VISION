"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  answerQuestions,
  confirmEntities,
  createProject,
  decide,
  getEntity,
  resumeWithInput,
  retryStage,
  startWorkflow,
  submitProposal,
  listActive,
  type SubmitResult,
} from "@vision/core";
import { requestExport, EXPORT_FORMATS, type ExportFormat } from "@vision/holo/store";
import { currentUser, db } from "@/lib/server/db";
import { projectOwner } from "@/lib/server/views";
import { ADDABLE, DEFAULTS, parseValues } from "@/lib/fields";
import type { ActionResult } from "@/lib/view";

const USER_SAID = { kind: "user_stated", excerpt_refs: [], assumption_refs: [], basis_note: null };
const SURE = { level: "high", justification: "Entered or approved by the user." };

/** Every action checks the project belongs to the current user (D15). */
async function own(projectId: string) {
  const user = await currentUser();
  if ((await projectOwner(projectId)) !== user.id) throw new Error("This project is not yours.");
  return user;
}

/** The pipeline's answer, in words a user can act on (Workflow Spec 7.3). */
function explain(r: SubmitResult): ActionResult {
  if (r.status === "committed") return { ok: true };
  const issues = r.issues.slice(0, 3).map((i) => i.message.replace(/^payload\.?/, "")).join("; ");
  return { ok: false, error: `Not saved: ${issues || "the change did not pass the checks"}.` };
}

async function asUser(projectId: string, operations: unknown[], origin: "user_edit" | "checkpoint_decision" = "user_edit"): Promise<ActionResult> {
  const user = await own(projectId);
  const r = await submitProposal(db(), { projectId, writer: "user", producedBy: user.actor, origin }, {
    engine: "user", task_id: "web", input_version: 0, operations, open_questions: [], notes: null,
  });
  revalidatePath(`/projects/${projectId}`);
  return explain(r);
}

const failure = (err: unknown): ActionResult => ({ ok: false, error: (err as Error).message });

// ---------------------------------------------------------------- intake (Stage 1)

const PURPOSES = ["academic", "personal", "startup", "hackathon", "other"];
const SKILLS = ["beginner", "intermediate", "advanced"];

export async function createProjectAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const idea = String(form.get("idea") ?? "").trim();
  if (idea.length < 20) return { ok: false, error: "Describe the idea in at least 20 characters." };
  if (idea.length > 8000) return { ok: false, error: "The idea is longer than 8,000 characters." };
  const purpose = String(form.get("purpose") ?? "academic");
  const skill = String(form.get("skill_level") ?? "intermediate");
  const team = Number(form.get("team_size") || 1);
  const deadline = String(form.get("deadline") ?? "").trim() || null;
  const hoursLow = Number(form.get("hours_low") || 0);
  const hoursHigh = Number(form.get("hours_high") || 0);
  if (!PURPOSES.includes(purpose) || !SKILLS.includes(skill)) return { ok: false, error: "Choose a purpose and a skill level from the lists." };
  if (!Number.isInteger(team) || team < 1 || team > 50) return { ok: false, error: "Team size must be a whole number from 1 to 50." };
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return { ok: false, error: "The deadline must be a date." };
  if ((hoursLow || hoursHigh) && !(hoursLow > 0 && hoursHigh >= hoursLow && hoursHigh <= 80)) {
    return { ok: false, error: "Hours per week: give a low and a high value, from 1 to 80, low first." };
  }
  const user = await currentUser();
  const q = db();
  const projectId = await createProject(q, user.id, idea.slice(0, 80));
  const r = await submitProposal(q, { projectId, writer: "user", producedBy: user.actor, origin: "user_edit" }, {
    engine: "user", task_id: "intake", input_version: 0, open_questions: [], notes: null,
    operations: [
      { op: "create", temp_ref: "new:1", type: "Idea", payload: { raw_text: idea, submitted_at: new Date().toISOString() }, provenance: USER_SAID, confidence: SURE },
      { op: "create", temp_ref: "new:2", type: "ProjectContext", provenance: USER_SAID, confidence: SURE, payload: {
        name: null, one_line: null, purpose, deadline, team_size: team, skill_level: skill,
        hours_per_week: hoursLow ? { low: hoursLow, likely: (hoursLow + hoursHigh) / 2, high: hoursHigh, unit: "hours/week" } : null,
        monthly_budget: null, project_types: [], enabled_packs: [],
      } },
    ],
  });
  if (r.status !== "committed") return explain(r);
  await startWorkflow(q, projectId);
  revalidatePath("/projects");
  redirect(`/projects/${projectId}`);
}

/** Intake is waiting for an English restatement (D21): replaces the idea and starts again. */
export async function restateIdeaAction(projectId: string, _prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  try {
    await own(projectId);
    const idea = String(form.get("idea") ?? "").trim();
    if (idea.length < 20) return { ok: false, error: "Describe the idea in at least 20 characters." };
    const current = (await listActive(db(), projectId)).filter((e) => e.type === "Idea");
    const ops: unknown[] = current.map((e) => ({ op: "retire", id: e.key, to: "superseded", replacement: "new:1", reason: "Restated by the user." }));
    ops.unshift({ op: "create", temp_ref: "new:1", type: "Idea", payload: { raw_text: idea, submitted_at: new Date().toISOString() }, provenance: USER_SAID, confidence: SURE });
    const r = await asUser(projectId, ops);
    if (!r.ok) return r;
    await resumeWithInput(db(), projectId);
    revalidatePath(`/projects/${projectId}`);
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}

export async function retryAction(projectId: string): Promise<ActionResult> {
  try {
    await own(projectId);
    await retryStage(db(), projectId);
    revalidatePath(`/projects/${projectId}`);
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}

// ---------------------------------------------------------------- Checkpoint 1 (Stage 3)

export async function confirmItemAction(projectId: string, keys: string[]): Promise<ActionResult> {
  try {
    const user = await own(projectId);
    await confirmEntities(db(), projectId, keys, user.actor);
    revalidatePath(`/projects/${projectId}`);
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}

export async function editItemAction(projectId: string, key: string, version: number, values: Record<string, string | boolean>): Promise<ActionResult> {
  try {
    await own(projectId);
    const e = await getEntity(db(), projectId, key);
    if (!e) return { ok: false, error: `${key} no longer exists.` };
    if (e.version !== version) return { ok: false, error: `${key} changed while you were editing. Reopen it to see the latest version.` };
    const payload = { ...e.payload, ...parseValues(e.type, values) };
    return await asUser(projectId, [{ op: "update", id: key, base_version: e.version, payload, provenance: { ...USER_SAID, basis_note: "Edited by the user." }, confidence: SURE }]);
  } catch (err) {
    return failure(err);
  }
}

export async function removeItemAction(projectId: string, key: string): Promise<ActionResult> {
  try {
    return await asUser(projectId, [{ op: "retire", id: key, to: "rejected", replacement: null, reason: "Removed by the user at Checkpoint 1." }]);
  } catch (err) {
    return failure(err);
  }
}

export async function addItemAction(projectId: string, type: string, values: Record<string, string | boolean>, featureKey: string | null): Promise<ActionResult> {
  try {
    if (!(ADDABLE as readonly string[]).includes(type)) return { ok: false, error: `${type} cannot be added here.` };
    const payload = { ...DEFAULTS[type], ...parseValues(type, values) };
    const ops: unknown[] = [{ op: "create", temp_ref: "new:1", type, payload, provenance: { ...USER_SAID, basis_note: "Added by the user." }, confidence: SURE }];
    if (type === "FunctionalRequirement") {
      if (!featureKey) return { ok: false, error: "Choose the feature this requirement belongs to." };
      ops.push({ op: "link", link_type: "part_of", from: "new:1", to: featureKey });
    }
    return await asUser(projectId, ops);
  } catch (err) {
    return failure(err);
  }
}

export async function answerQuestionAction(projectId: string, key: string, answer: { text: string } | { assume: true } | { skip: true }): Promise<ActionResult> {
  try {
    const user = await own(projectId);
    if ("text" in answer && answer.text.trim().length < 1) return { ok: false, error: "Write an answer, or let VISION assume." };
    const a = "text" in answer ? { key, answer: answer.text.trim().slice(0, 600) } : "assume" in answer ? { key, assume: true as const } : { key, skip: true as const };
    const r = await answerQuestions(db(), projectId, [a], user.actor);
    revalidatePath(`/projects/${projectId}`);
    return explain(r);
  } catch (err) {
    return failure(err);
  }
}

/** Approve (confirm) or Revise Checkpoint 1 (Workflow Spec 3.1). */
export async function decideCp1Action(projectId: string, decision: "confirm" | "revise", shown: string[]): Promise<ActionResult> {
  try {
    const user = await own(projectId);
    await decide(db(), projectId, "CP1", { decision, actor: user.actor, shown, recommendation: "confirm" });
    revalidatePath(`/projects/${projectId}`);
    revalidatePath("/projects");
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}

/**
 * Checkpoint 2 (Workflow Spec 5.1): Proceed → Architect, Reshape → Clarify. "Accept changes"
 * (ScopeChange) and "Stop" (feasibility report) are not offered until their stages are built.
 */
export async function decideCp2Action(projectId: string, decision: "proceed" | "reshape", shown: string[], recommendation: string | null): Promise<ActionResult> {
  try {
    const user = await own(projectId);
    await decide(db(), projectId, "CP2", { decision, actor: user.actor, shown, recommendation });
    revalidatePath(`/projects/${projectId}`);
    revalidatePath("/projects");
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}


/**
 * Checkpoint 3 · Key decisions (Workflow Spec 5.1): the user's choice for every decision is
 * written as the user's own fields (chosen, decided_by), then the checkpoint is decided. A choice
 * equal to QUANTUM's recommendation is recorded as accepted; any other is an override.
 */
/**
 * Checkpoint 4 (Workflow Spec 3): the user rejects or defers each proposal, or leaves it open, then
 * finishes. Adopting needs Merge, which is not built: the server refuses it as well as the screen.
 */
export async function decideCp4Action(projectId: string, choices: Record<string, string>, shown: string[]): Promise<ActionResult> {
  try {
    const user = await own(projectId);
    const q = db();
    const proposals = (await listActive(q, projectId)).filter((e) => e.type === "ArchitectureVariant" || e.type === "Enhancement");
    const ops: unknown[] = [];
    const counts: Record<string, number> = { rejected: 0, deferred: 0, proposed: 0 };
    for (const e of proposals) {
      const state = choices[e.key] ?? "proposed";
      if (state === "adopted") return { ok: false, error: "Adopting a proposal needs the merge step, which is not built yet." };
      if (!(state in counts)) return { ok: false, error: `${state} is not a choice for ${e.key}.` };
      counts[state]!++;
      if (state !== e.payload.decision_state) {
        ops.push({ op: "update", id: e.key, base_version: e.version, payload: { ...e.payload, decision_state: state }, provenance: e.provenance, confidence: e.confidence });
      }
    }
    if (ops.length) {
      const r = await asUser(projectId, ops, "checkpoint_decision");
      if (!r.ok) return r;
    }
    await decide(q, projectId, "CP4", { decision: "done", actor: user.actor, shown, recommendation: "done", details: { choices, ...counts } });
    revalidatePath(`/projects/${projectId}`);
    revalidatePath("/projects");
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}

export async function decideCp3Action(projectId: string, choices: Record<string, string>, shown: string[]): Promise<ActionResult> {
  try {
    const user = await own(projectId);
    const q = db();
    const decisions = (await listActive(q, projectId)).filter((e) => e.type === "Decision");
    const missing = decisions.filter((d) => !choices[d.key]);
    if (missing.length) return { ok: false, error: `Choose an option for ${missing.map((d) => d.key).join(", ")} first.` };
    const ops: unknown[] = [];
    let overrides = 0;
    for (const d of decisions) {
      const chosen = choices[d.key]!;
      if (!(d.payload.options as string[]).includes(chosen)) return { ok: false, error: `${chosen} is not an option of ${d.key}.` };
      const decidedBy = d.payload.recommended ? (chosen === d.payload.recommended ? "accepted_recommendation" : "user_override") : "user_choice";
      if (decidedBy === "user_override") overrides++;
      ops.push({ op: "update", id: d.key, base_version: d.version, payload: { ...d.payload, chosen, decided_by: decidedBy }, provenance: d.provenance, confidence: d.confidence });
    }
    const r = await asUser(projectId, ops, "checkpoint_decision");
    if (!r.ok) return r;
    await decide(q, projectId, "CP3", {
      decision: "decide", actor: user.actor, shown, recommendation: "decide",
      details: { choices, overrides },
    });
    revalidatePath(`/projects/${projectId}`);
    revalidatePath("/projects");
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}

// ---------------------------------------------------------------- Exports (HOLO, D38)

export async function requestExportAction(projectId: string, format: ExportFormat): Promise<ActionResult> {
  try {
    await own(projectId);
    if (!EXPORT_FORMATS.includes(format)) return { ok: false, error: "Unknown format." };
    await requestExport(db(), projectId, format);
    revalidatePath(`/projects/${projectId}`);
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}
