import type { TaskContext, TaskOutcome } from "@vision/core";
import { GatewayError } from "@vision/gateway";

/** Task plumbing shared by every engine: outcomes, gateway failures, provenance stamping. */

export const ok: TaskOutcome = { status: "succeeded" };
export const fail = (reason: string, retryable = true): TaskOutcome => ({ status: "failed", reason, retryable });

/** What every model call of a task records in the cost ledger. */
export function taskMeta(ctx: TaskContext, engine: string, promptVersion: string) {
  return { projectId: ctx.job.project_id, engine, task: ctx.job.task, jobId: ctx.job.id, promptVersion };
}

/** A task context whose submissions carry the prompt version and model (provenance, D10). */
export function withProducedBy(ctx: TaskContext, promptVersion: string, modelId: string | undefined): TaskContext {
  return { ...ctx, submit: (proposal, opts) => ctx.submit(proposal, { ...opts, producedBy: { prompt_version: promptVersion, model_id: modelId ?? null } }) };
}

/** Runs a task body and turns gateway failures into the right outcome (Workflow Spec 7). */
export async function guarded(body: () => Promise<TaskOutcome>): Promise<TaskOutcome> {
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

/** Writes or refreshes one section narrative: create, update, or suggest if the user confirmed or edited it. */
export function narrativeOp(
  existing: { key: string; version: number; status: string; user_edited_fields: string[] } | undefined,
  payload: Record<string, unknown>,
  tempRef: string,
  basisNote: string,
): Record<string, unknown> & { op: string } {
  const prov = { provenance: { kind: "derived" as const, excerpt_refs: [], assumption_refs: [], basis_note: basisNote }, confidence: { level: "medium" as const, justification: basisNote.slice(0, 300) } };
  if (!existing) return { op: "create", temp_ref: tempRef, type: "SectionNarrative", payload, ...prov };
  if (existing.status === "confirmed" || existing.user_edited_fields.length) return { op: "suggest", id: existing.key, base_version: existing.version, payload, reason: "Refreshed from the latest model." };
  return { op: "update", id: existing.key, base_version: existing.version, payload, ...prov };
}
