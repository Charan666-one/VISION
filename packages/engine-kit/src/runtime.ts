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
      // Re-queueing at once would hit the same daily limit: stop the stage; the user retries later (D32).
      if (err.kind === "daily_limit") return fail(`The model service's daily allowance is used up. ${err.message}. Retry this stage then.`, false);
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

/**
 * The team's available hours before the deadline (QUANTUM's Validate task, used by VERITAS's time
 * finding): hours per week per person × team size × weeks from `today` to the deadline. Null when
 * the deadline or the hours are not known. Deterministic: this is VISION's own arithmetic.
 */
export function availableHours(
  ctx: { deadline: string | null; team_size: number; hours_per_week: unknown } | null,
  today: Date = new Date(),
): { low: number; likely: number; high: number; weeks: number } | null {
  const h = ctx?.hours_per_week as { low: number; likely: number; high: number } | null | undefined;
  if (!ctx?.deadline || !h) return null;
  const days = (Date.parse(`${ctx.deadline}T00:00:00Z`) - Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) / 86_400_000;
  const weeks = Math.max(0, days / 7);
  const n = Math.max(1, ctx.team_size);
  const r = (x: number) => Math.round(x * weeks * n);
  return { low: r(h.low), likely: r(h.likely), high: r(h.high), weeks: Math.round(weeks * 10) / 10 };
}

/** PERT expected value of a three-point range (Engine Contracts 9). */
export const pert = (r: { low: number; likely: number; high: number }) => Math.round((r.low + 4 * r.likely + r.high) / 6);
