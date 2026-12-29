import type { ProducedBy, Writer } from "@vision/model";
import { inTransaction, type Db } from "../db/pool";
import { submitProposal } from "../pipeline/submit";
import type { SubmitResult } from "../pipeline/types";
import { LEASE_MS, MAX_PARALLEL_PER_PROJECT } from "./definition";
import { advance, emit } from "./orchestrator";

/**
 * The shared job queue (Workflow Spec 4): one queue in PostgreSQL, fair round-robin across
 * projects, at most 3 running tasks per project, leases with heartbeats, idempotent jobs.
 */

export interface Job {
  id: string;
  project_id: string;
  stage: string;
  run_number: number;
  task_group: number;
  engine: string;
  task: string;
  input_version: number;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  attempts: number;
  max_attempts: number;
  timeout_ms: number;
}

export type TaskOutcome =
  | { status: "succeeded"; summary?: Record<string, unknown> }
  | { status: "failed"; reason: string; retryable?: boolean }
  /** The task cannot go on without the user (e.g. the idea must be restated in English, D21). */
  | { status: "needs_user"; message: string }
  /** The project's budget cannot cover the task even at minimum depth (Workflow Spec 8). */
  | { status: "paused_budget"; message: string };

export interface TaskContext {
  db: Db;
  job: Job;
  signal: AbortSignal;
  /** Submits a proposal as this job's engine. Discarded (not committed) if the job was cancelled. */
  submit: (proposal: unknown, opts?: { boundaryRegenerations?: number; producedBy?: Partial<ProducedBy> }) => Promise<SubmitResult | { status: "discarded" }>;
  /** Real progress only (Workflow Spec 4: no simulated progress). */
  progress: (done: number, total: number, label: string) => Promise<void>;
  /**
   * Time spent waiting for the model provider's rate window is not work: it moves the task's
   * timeout back by that much, up to MAX_WAIT_EXTENSION_MS in all (D29).
   */
  extendDeadline: (ms: number) => void;
}

/** The most a task's timeout can be extended by provider waits (D29). */
export const MAX_WAIT_EXTENSION_MS = 10 * 60_000;

export type TaskHandler = (ctx: TaskContext) => Promise<TaskOutcome>;

/** Handlers by "ENGINE.task", plus the engine version stamped on its output. */
export interface HandlerRegistry {
  [engineTask: string]: { version: string; run: TaskHandler };
}

/** Claims the next job this worker can run, fairly across projects. */
export async function claimJob(db: Db, workerId: string, engineTasks: readonly string[]): Promise<Job | null> {
  await requeueExpired(db);
  return inTransaction(db, async (tx) => {
    const { rows } = await tx.query(
      `SELECT j.id FROM jobs j
         JOIN workflow_state w ON w.project_id = j.project_id
        WHERE j.status = 'queued'
          AND (j.engine || '.' || j.task) = ANY($1)
          AND (SELECT count(*) FROM jobs r WHERE r.project_id = j.project_id AND r.status = 'running') < $2
        ORDER BY w.last_claimed_at NULLS FIRST, j.created_at
        LIMIT 1
        FOR UPDATE OF j, w SKIP LOCKED`,
      [engineTasks, MAX_PARALLEL_PER_PROJECT],
    );
    if (!rows[0]) return null;
    const { rows: claimed } = await tx.query(
      `UPDATE jobs SET status = 'running', attempts = attempts + 1, worker_id = $2,
              lease_until = now() + ($3 || ' milliseconds')::interval, started_at = coalesce(started_at, now())
        WHERE id = $1 RETURNING *`,
      [rows[0].id, workerId, LEASE_MS],
    );
    const job = claimed[0] as Job;
    await tx.query(`UPDATE workflow_state SET last_claimed_at = clock_timestamp() WHERE project_id = $1`, [job.project_id]);
    await emit(tx, job.project_id, "task_started", { job: job.id, task: `${job.engine}.${job.task}`, attempt: job.attempts });
    return job;
  });
}

/** Extends the lease while the task runs. Returns false if the job is no longer this worker's. */
export async function heartbeat(db: Db, jobId: string, workerId: string): Promise<boolean> {
  const r = await db.query(
    `UPDATE jobs SET lease_until = now() + ($3 || ' milliseconds')::interval WHERE id = $1 AND worker_id = $2 AND status = 'running'`,
    [jobId, workerId, LEASE_MS],
  );
  return (r.rowCount ?? 0) > 0;
}

/** A crashed worker's lease expires and the job is queued again, or fails once its attempts are used up (Workflow Spec 7.2). */
export async function requeueExpired(db: Db): Promise<void> {
  await db.query(
    `UPDATE jobs SET status = 'queued', worker_id = NULL, lease_until = NULL
      WHERE status = 'running' AND lease_until < now() AND attempts < max_attempts`,
  );
  const { rows } = await db.query(
    `UPDATE jobs SET status = 'failed', error = 'the worker stopped responding', finished_at = now()
      WHERE status = 'running' AND lease_until < now() AND attempts >= max_attempts RETURNING project_id`,
  );
  for (const r of rows) await advance(db, r.project_id as string);
}

/** Records a job's outcome and moves the workflow on. */
export async function completeJob(db: Db, job: Job, workerId: string, outcome: TaskOutcome): Promise<void> {
  const final = await inTransaction(db, async (tx) => {
    const { rows } = await tx.query(`SELECT status, worker_id, attempts, max_attempts FROM jobs WHERE id = $1 FOR UPDATE`, [job.id]);
    const cur = rows[0];
    // Cancelled, or re-claimed by another worker after this one's lease expired: drop the result.
    if (!cur || cur.status !== "running" || cur.worker_id !== workerId) return false;
    if (outcome.status === "succeeded") {
      await tx.query(`UPDATE jobs SET status = 'succeeded', result = $2, finished_at = now(), lease_until = NULL WHERE id = $1`, [
        job.id, outcome.summary ?? {},
      ]);
      await emit(tx, job.project_id, "task_finished", { job: job.id, task: `${job.engine}.${job.task}`, outcome: "succeeded" });
    } else if (outcome.status === "needs_user") {
      await tx.query(`UPDATE jobs SET status = 'succeeded', result = $2, finished_at = now(), lease_until = NULL WHERE id = $1`, [
        job.id, { needs_user: outcome.message },
      ]);
      await tx.query(
        `UPDATE workflow_state SET status = 'waiting_input', status_reason = $2, updated_at = now() WHERE project_id = $1 AND status = 'running'`,
        [job.project_id, outcome.message],
      );
      await emit(tx, job.project_id, "waiting_input", { stage: job.stage, message: outcome.message });
    } else if (outcome.status === "paused_budget") {
      // The job is put back unstarted, so a retry after the budget is raised runs it again.
      await tx.query(`UPDATE jobs SET status = 'failed', error = $2, finished_at = now(), lease_until = NULL WHERE id = $1`, [job.id, outcome.message]);
      await tx.query(
        `UPDATE workflow_state SET status = 'paused_budget', status_reason = $2, updated_at = now() WHERE project_id = $1 AND status = 'running'`,
        [job.project_id, outcome.message],
      );
      await emit(tx, job.project_id, "paused_budget", { stage: job.stage, message: outcome.message });
    } else if (outcome.retryable !== false && cur.attempts < cur.max_attempts) {
      await tx.query(`UPDATE jobs SET status = 'queued', error = $2, worker_id = NULL, lease_until = NULL WHERE id = $1`, [job.id, outcome.reason]);
      await emit(tx, job.project_id, "task_retrying", { job: job.id, task: `${job.engine}.${job.task}`, reason: outcome.reason });
      return false;
    } else {
      await tx.query(`UPDATE jobs SET status = 'failed', error = $2, finished_at = now(), lease_until = NULL WHERE id = $1`, [job.id, outcome.reason]);
      await emit(tx, job.project_id, "task_finished", { job: job.id, task: `${job.engine}.${job.task}`, outcome: "failed", reason: outcome.reason });
    }
    return true;
  });
  if (final) await advance(db, job.project_id);
}

/**
 * Runs one job if one is available. Returns false when there is nothing to do.
 * Engines are plugged in through `handlers`; a job whose engine has no handler stays queued
 * until a worker that has it arrives (an engine that isn't built yet is never faked).
 */
export async function runOnce(db: Db, workerId: string, handlers: HandlerRegistry): Promise<boolean> {
  const job = await claimJob(db, workerId, Object.keys(handlers));
  if (!job) return false;
  const entry = handlers[`${job.engine}.${job.task}`]!;
  const controller = new AbortController();
  let deadline = Date.now() + job.timeout_ms;
  let extended = 0;
  let timer = setTimeout(() => controller.abort(new Error("timeout")), job.timeout_ms);
  const extendDeadline = (ms: number) => {
    const add = Math.max(0, Math.min(ms, MAX_WAIT_EXTENSION_MS - extended));
    if (!add || controller.signal.aborted) return;
    extended += add;
    deadline += add;
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new Error("timeout")), deadline - Date.now());
  };
  const beat = setInterval(() => void heartbeat(db, job.id, workerId), LEASE_MS / 3);
  const ctx: TaskContext = {
    db,
    job,
    signal: controller.signal,
    submit: async (proposal, opts = {}) => {
      const { rows } = await db.query(`SELECT status, worker_id FROM jobs WHERE id = $1`, [job.id]);
      if (rows[0]?.status !== "running" || rows[0]?.worker_id !== workerId) return { status: "discarded" };
      return submitProposal(
        db,
        {
          projectId: job.project_id,
          writer: job.engine as Writer,
          producedBy: { actor_type: "engine", actor: `${job.engine} ${entry.version}`, prompt_version: null, model_id: null, ...opts.producedBy },
          origin: "engine_proposal",
          originRef: job.id,
          boundaryRegenerations: opts.boundaryRegenerations,
        },
        proposal,
      );
    },
    progress: (done, total, label) => emit(db, job.project_id, "task_progress", { job: job.id, done, total, label }),
    extendDeadline,
  };
  let outcome: TaskOutcome;
  try {
    outcome = await Promise.race([
      entry.run(ctx),
      new Promise<never>((_, reject) => controller.signal.addEventListener("abort", () => reject(controller.signal.reason))),
    ]);
  } catch (err) {
    const timedOut = controller.signal.aborted;
    outcome = { status: "failed", reason: timedOut ? `timed out after ${job.timeout_ms + extended} ms` : (err as Error).message, retryable: true };
  } finally {
    clearTimeout(timer);
    clearInterval(beat);
  }
  await completeJob(db, job, workerId, outcome);
  return true;
}

/** Runs jobs until none is left that these handlers can take. For tests and the local dev worker. */
export async function drain(db: Db, workerId: string, handlers: HandlerRegistry, max = 200): Promise<number> {
  let n = 0;
  while (n < max && (await runOnce(db, workerId, handlers))) n++;
  return n;
}
