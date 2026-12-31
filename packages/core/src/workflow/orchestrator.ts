import type { ProducedBy } from "@vision/model";
import { inTransaction, type Db, type Tx } from "../db/pool";
import { submitProposal } from "../pipeline/submit";
import { listEntities, projectVersion } from "../store/read";
import { confirmEntitiesTx } from "../checkpoint-ops";
import {
  DECISION_TASKS,
  EXIT_GATES,
  STAGE_TASKS,
  TRANSITIONS,
  isCheckpoint,
  type Checkpoint,
  type TaskSpec,
  type WorkflowState,
} from "./definition";
import { loadModelView, runGates, type GateViolation } from "./gates";

/**
 * VISION CORE's workflow orchestrator (Workflow Spec). The state lives in PostgreSQL;
 * every function here is safe to call again (it only acts on what is due).
 */

export type StageStatus = "queued" | "running" | "completed" | "incomplete" | "paused_budget" | "cancelled" | "waiting_input" | "waiting" | "decided";

export interface WorkflowRow {
  project_id: string;
  state: WorkflowState;
  status: StageStatus;
  run_number: number;
  status_reason: string | null;
  return_to: string | null;
  decision: string | null;
}

export const CORE_ACTOR: ProducedBy = { actor_type: "system", actor: "CORE 1.0", prompt_version: null, model_id: null };

/**
 * Failures a stage tolerates (Workflow Spec 7.1): the stage goes on, with the gap recorded.
 * Every other failed task makes the stage incomplete.
 */
export const TOLERATED_FAILURES: Partial<Record<WorkflowState, string[]>> = {
  Research: ["COGNITO.concepts_and_prerequisites"],
  Validate: ["QUANTUM.validate"],
  Evolve: ["EVOLVE.alternative_architecture", "EVOLVE.enhancements"],
};

/**
 * What CORE does when a checkpoint's decision tasks have finished, before the state moves on.
 * CP1 confirm: the reconstruction the user approved becomes the confirmed baseline (Workflow
 * Spec 3.1 and 5.1): every still-proposed entity of the CP1 shown set is confirmed.
 */
export const CP1_SHOWN_TYPES = ["Problem", "Objective", "UserPersona", "FunctionalRequirement", "Constraint", "ProjectContext",
  "SystemInput", "ProcessingStep", "SystemOutput", "Feature", "ConceptualBlock", "Assumption"] as const;

const AFTER_DECISION: Record<string, (tx: Tx, projectId: string) => Promise<void>> = {
  "CP1.confirm": async (tx, projectId) => {
    const shown = (await listEntities(tx, projectId, { types: CP1_SHOWN_TYPES, statuses: ["proposed"] }))
      // CP1 shows must and should requirements only (Workflow Spec 5.1).
      .filter((e) => e.type !== "FunctionalRequirement" || ["must", "should"].includes(e.payload.priority as string));
    if (shown.length) await confirmEntitiesTx(tx, projectId, shown.map((e) => e.key), CORE_ACTOR, "CP1.confirm");
  },
};

export async function emit(q: Db | Tx, projectId: string, type: string, data: Record<string, unknown> = {}) {
  await q.query(`INSERT INTO workflow_events(project_id, type, data) VALUES ($1, $2, $3)`, [projectId, type, data]);
}

export async function getWorkflow(q: Db | Tx, projectId: string): Promise<WorkflowRow | null> {
  const { rows } = await q.query(`SELECT * FROM workflow_state WHERE project_id = $1`, [projectId]);
  return (rows[0] as WorkflowRow | undefined) ?? null;
}

async function lockWorkflow(tx: Tx, projectId: string): Promise<WorkflowRow> {
  const { rows } = await tx.query(`SELECT * FROM workflow_state WHERE project_id = $1 FOR UPDATE`, [projectId]);
  if (!rows[0]) throw new Error(`project ${projectId} has no workflow; call startWorkflow first`);
  return rows[0] as WorkflowRow;
}

async function setState(tx: Tx, projectId: string, patch: Partial<WorkflowRow>) {
  const cols = Object.keys(patch);
  const sets = cols.map((c, i) => `${c} = $${i + 2}`).join(", ");
  await tx.query(`UPDATE workflow_state SET ${sets}, updated_at = now() WHERE project_id = $1`, [projectId, ...Object.values(patch)]);
}

/** Starts the workflow at Intake. Call after the Idea and ProjectContext are stored. */
export async function startWorkflow(db: Db, projectId: string): Promise<void> {
  await db.query(
    `INSERT INTO workflow_state(project_id, state, status) VALUES ($1, 'Intake', 'running') ON CONFLICT (project_id) DO NOTHING`,
    [projectId],
  );
  await emit(db, projectId, "stage_started", { stage: "Intake" });
  await advance(db, projectId);
}

/** The plan the current state is running: a stage's tasks, or a checkpoint's decision tasks. */
function planOf(w: WorkflowRow): TaskSpec[][] | undefined {
  if (isCheckpoint(w.state)) return w.decision ? DECISION_TASKS[w.state]?.[w.decision] : undefined;
  return STAGE_TASKS[w.state as keyof typeof STAGE_TASKS];
}

interface JobRow {
  id: string;
  engine: string;
  task: string;
  task_group: number;
  status: string;
  error: string | null;
}

/**
 * Moves the project forward as far as it can: enqueues the next task group, or exits the
 * stage through its gates into the next state. Called after every job and every decision.
 */
export async function advance(db: Db, projectId: string): Promise<WorkflowRow> {
  // Acknowledgeable gate findings are written after the transaction, through the pipeline.
  let ack: GateViolation[] = [];
  let moved = false;
  const row = await inTransaction(db, async (tx) => {
    const w = await lockWorkflow(tx, projectId);
    if (w.status !== "running") return w;
    const plan = planOf(w);
    if (!plan) {
      await setState(tx, projectId, { status: "incomplete", status_reason: `${w.state} is not built yet` });
      await emit(tx, projectId, "stage_incomplete", { stage: w.state, reason: "not built yet" });
      return { ...w, status: "incomplete" as const };
    }
    const { rows } = await tx.query(
      `SELECT id, engine, task, task_group, status, error FROM jobs WHERE project_id = $1 AND stage = $2 AND run_number = $3`,
      [projectId, w.state, w.run_number],
    );
    const jobs = rows as JobRow[];
    const tolerated = TOLERATED_FAILURES[w.state] ?? [];
    for (let g = 0; g < plan.length; g++) {
      const groupJobs = jobs.filter((j) => j.task_group === g);
      if (!groupJobs.length) {
        await enqueueGroup(tx, projectId, w, g, plan[g]!);
        return w;
      }
      if (groupJobs.some((j) => j.status === "queued" || j.status === "running")) return w;
      const failed = groupJobs.filter((j) => j.status === "failed" && !tolerated.includes(`${j.engine}.${j.task}`));
      if (failed.length) {
        const reason = failed.map((j) => `${j.engine} ${j.task}: ${j.error ?? "failed"}`).join("; ");
        await setState(tx, projectId, { status: "incomplete", status_reason: reason });
        await emit(tx, projectId, "stage_incomplete", { stage: w.state, reason });
        return { ...w, status: "incomplete" as const };
      }
    }
    // Every group is done: check the exit gates, then move on.
    if (!isCheckpoint(w.state)) {
      const gates = EXIT_GATES[w.state as keyof typeof EXIT_GATES] ?? [];
      const results = runGates(await loadModelView(tx, projectId), gates);
      const missing = results.filter((r) => !r.implemented).map((r) => r.gate);
      const blocking = results.flatMap((r) => r.violations).filter((v) => v.severity === "blocking");
      if (missing.length || blocking.length) {
        const reason = missing.length
          ? `gates not built yet: ${missing.join(", ")}`
          : blocking.map((v) => `${v.gate}: ${v.message}`).join("; ");
        await setState(tx, projectId, { status: "incomplete", status_reason: reason });
        await emit(tx, projectId, "stage_incomplete", { stage: w.state, reason, gates: blocking });
        return { ...w, status: "incomplete" as const };
      }
      ack = results.flatMap((r) => r.violations).filter((v) => v.severity === "acknowledgeable");
    }
    const event = isCheckpoint(w.state) ? w.decision! : "complete";
    const after = isCheckpoint(w.state) ? AFTER_DECISION[`${w.state}.${event}`] : undefined;
    if (after) await after(tx, projectId);
    moved = true;
    return transition(tx, w, event);
  });
  if (ack.length) await recordAcknowledgeable(db, projectId, row, ack);
  // The new state may have work to queue right away.
  if (moved && row.status === "running") return advance(db, projectId);
  return (await getWorkflow(db, projectId))!;
}

async function enqueueGroup(tx: Tx, projectId: string, w: WorkflowRow, group: number, tasks: TaskSpec[]) {
  const version = await projectVersion(tx, projectId);
  for (const t of tasks) {
    // Idempotent: the same key returns the existing job (Workflow Spec 4).
    await tx.query(
      `INSERT INTO jobs(project_id, stage, run_number, task_group, engine, task, input_version, status, timeout_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'queued', $8)
       ON CONFLICT (project_id, stage, run_number, engine, task, input_version) DO NOTHING`,
      [projectId, w.state, w.run_number, group, t.engine, t.task, version, t.expectedMs * 3],
    );
  }
  await emit(tx, projectId, "tasks_queued", { stage: w.state, group, tasks: tasks.map((t) => `${t.engine}.${t.task}`) });
}

async function transition(tx: Tx, w: WorkflowRow, event: string): Promise<WorkflowRow> {
  const next = TRANSITIONS[w.state][event];
  if (!next) throw new Error(`no transition from ${w.state} on ${event}`);
  const status: StageStatus = isCheckpoint(next) ? "waiting" : next === "Ready" ? "completed" : "running";
  const patch = { state: next, status, run_number: w.run_number + 1, status_reason: null, decision: null };
  await setState(tx, w.project_id, patch);
  await emit(tx, w.project_id, "stage_completed", { stage: w.state, event });
  await emit(tx, w.project_id, isCheckpoint(next) ? "checkpoint_ready" : next === "Ready" ? "blueprint_ready" : "stage_started", { stage: next });
  return { ...w, ...patch };
}

/** Acknowledgeable gate failures become OpenQuestions, shown at the next checkpoint and in §28 (Workflow Spec 5.2). */
export async function recordAcknowledgeable(db: Db, projectId: string, w: Pick<WorkflowRow, "state" | "run_number">, violations: GateViolation[]) {
  const cp = isCheckpoint(w.state) ? Number(w.state.slice(2)) : null;
  // A finding already recorded and still open is not recorded again (CORE's audit records them before the exit gates run).
  const open = new Set((await loadModelView(db, projectId)).ofType("OpenQuestion").filter((q) => q.payload.state === "open").map((q) => String(q.payload.question)));
  violations = violations.filter((v) => !open.has(`${v.gate}: ${v.message}`.slice(0, 400)));
  if (!violations.length) return;
  await submitProposal(db, { projectId, writer: "CORE", producedBy: CORE_ACTOR, origin: "system", originRef: "gates" }, {
    engine: "CORE 1.0",
    task_id: `gates:${w.run_number}`,
    input_version: 0,
    operations: [],
    open_questions: violations.slice(0, 20).map((v) => ({
      question: `${v.gate}: ${v.message}`.slice(0, 400),
      severity: "affects_section",
      about: v.about.slice(0, 20),
      target_checkpoint: cp,
      route: "checkpoint",
    })),
    notes: null,
  });
}

export interface DecisionInput {
  decision: string;
  actor: ProducedBy;
  /** What the checkpoint showed (keys), for the decision log. */
  shown?: string[];
  recommendation?: string | null;
  details?: Record<string, unknown>;
}

/** Records a checkpoint decision (D14) and moves the workflow on. */
export async function decide(db: Db, projectId: string, checkpoint: Checkpoint, input: DecisionInput): Promise<WorkflowRow> {
  await inTransaction(db, async (tx) => {
    const w = await lockWorkflow(tx, projectId);
    if (w.state !== checkpoint || w.status !== "waiting") throw new Error(`${checkpoint} is not waiting (state ${w.state}, ${w.status})`);
    if (!TRANSITIONS[checkpoint][input.decision]) throw new Error(`${input.decision} is not a decision at ${checkpoint}`);
    const recommendation = input.recommendation ?? null;
    await tx.query(
      `INSERT INTO checkpoint_decisions(project_id, checkpoint, decision, shown, recommendation, differs_from_recommendation, details, actor, project_version)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [projectId, checkpoint, input.decision, JSON.stringify(input.shown ?? []), recommendation,
        recommendation !== null && recommendation !== input.decision, input.details ?? {}, input.actor, await projectVersion(tx, projectId)],
    );
    await emit(tx, projectId, "checkpoint_decided", { checkpoint, decision: input.decision });
    if (DECISION_TASKS[checkpoint]?.[input.decision]) {
      await setState(tx, projectId, { status: "running", decision: input.decision, run_number: w.run_number + 1 });
    } else {
      await transition(tx, w, input.decision);
    }
  });
  return advance(db, projectId);
}

/** Retries an incomplete stage from where it failed; completed tasks are not repeated (Workflow Spec 7.1). */
export async function retryStage(db: Db, projectId: string): Promise<WorkflowRow> {
  await inTransaction(db, async (tx) => {
    const w = await lockWorkflow(tx, projectId);
    if (w.status !== "incomplete" && w.status !== "waiting_input" && w.status !== "paused_budget") throw new Error(`nothing to retry (${w.state} is ${w.status})`);
    const r = await tx.query(
      `UPDATE jobs SET status = 'queued', attempts = 0, error = NULL, worker_id = NULL, lease_until = NULL
        WHERE project_id = $1 AND stage = $2 AND run_number = $3 AND status = 'failed'`,
      [projectId, w.state, w.run_number],
    );
    // A gate failure or a waiting stage has no failed job to re-run: start the stage again.
    const patch = r.rowCount ? { status: "running" as const, status_reason: null } : { status: "running" as const, status_reason: null, run_number: w.run_number + 1 };
    await setState(tx, projectId, patch);
    await emit(tx, projectId, "stage_retried", { stage: w.state });
  });
  return advance(db, projectId);
}

/**
 * Cancels the running stage (Workflow Spec 4): queued and running jobs are cancelled (a running
 * task's later proposals are discarded), committed work stays, and the workflow returns to
 * the last decided checkpoint, or Intake.
 */
export async function cancelStage(db: Db, projectId: string): Promise<WorkflowRow> {
  return inTransaction(db, async (tx) => {
    const w = await lockWorkflow(tx, projectId);
    if (w.status !== "running") throw new Error(`${w.state} is not running`);
    await tx.query(
      `UPDATE jobs SET status = 'cancelled', finished_at = now() WHERE project_id = $1 AND stage = $2 AND run_number = $3 AND status IN ('queued', 'running')`,
      [projectId, w.state, w.run_number],
    );
    const { rows } = await tx.query(
      `SELECT checkpoint FROM checkpoint_decisions WHERE project_id = $1 ORDER BY decided_at DESC, id DESC LIMIT 1`,
      [projectId],
    );
    const back = (rows[0]?.checkpoint as Checkpoint | undefined) ?? null;
    const patch = back
      ? { state: back, status: "waiting" as const, run_number: w.run_number + 1, status_reason: `${w.state} was cancelled`, decision: null }
      : { status: "cancelled" as const, status_reason: `${w.state} was cancelled` };
    await setState(tx, projectId, patch);
    await emit(tx, projectId, "stage_cancelled", { stage: w.state, returned_to: back });
    return { ...w, ...patch } as WorkflowRow;
  });
}

/** Intake waits when the idea must be restated (D21); call this after the new Idea is stored. */
export async function resumeWithInput(db: Db, projectId: string): Promise<WorkflowRow> {
  await inTransaction(db, async (tx) => {
    const w = await lockWorkflow(tx, projectId);
    if (w.status !== "waiting_input" && !(w.state === "Intake" && w.status === "cancelled")) {
      throw new Error(`${w.state} is not waiting for input`);
    }
    await setState(tx, projectId, { status: "running", status_reason: null, run_number: w.run_number + 1 });
  });
  return advance(db, projectId);
}
