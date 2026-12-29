import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  advance,
  cancelStage,
  claimJob,
  completeJob,
  decide,
  drain,
  getEntity,
  getWorkflow,
  listActive,
  requeueExpired,
  resumeWithInput,
  retryStage,
  runOnce,
  startWorkflow,
  submitProposal,
  userActor,
  type Db,
  type HandlerRegistry,
  type TaskContext,
} from "../src";
import { FR, OBJECTIVE, PROBLEM, create, freshDb, inference, newProject, proposal } from "./helpers";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await freshDb()));
afterAll(async () => close());

const IDEA = "An app that helps university students plan revision from their lecture notes.";
const CTX = {
  name: null, one_line: null, purpose: "academic", deadline: null, team_size: 1, skill_level: "intermediate",
  hours_per_week: null, monthly_budget: null, project_types: [], enabled_packs: [],
};

/** The user's intake: the idea and the project context (Workflow Spec 3, Intake). */
async function intake(projectId: string, idea = IDEA) {
  const r = await submitProposal(db, { projectId, writer: "user", producedBy: userActor("u"), origin: "user_edit" }, proposal("user", [
    create(1, "Idea", { raw_text: idea, submitted_at: new Date().toISOString() }, { ...inference, kind: "user_stated" }),
    create(2, "ProjectContext", CTX, { ...inference, kind: "user_stated" }),
  ]));
  expect(r.status).toBe("committed");
}

const ok = { status: "succeeded" as const };

/** Stand-in GENESIS tasks: they write real proposals through the pipeline, like the engine will. */
const classify = async (ctx: TaskContext) => {
  const c = await getEntity(ctx.db, ctx.job.project_id, "CTX-001");
  const r = await ctx.submit(proposal("GENESIS", [{
    op: "update", id: "CTX-001", base_version: c!.version,
    payload: { ...c!.payload, project_types: ["web_app"], enabled_packs: ["software"] },
    provenance: inference, confidence: { level: "high", justification: "j" },
  }]));
  return r.status === "committed" ? ok : { status: "failed" as const, reason: JSON.stringify(r) };
};

const genesis: HandlerRegistry = {
  "GENESIS.classify": { version: "0.0-test", run: classify },
  "GENESIS.reconstruct": {
    version: "0.0-test",
    run: async (ctx) => {
      const r = await ctx.submit(proposal("GENESIS", [
        create(1, "Problem", PROBLEM),
        create(2, "Objective", OBJECTIVE),
        create(3, "Feature", { name: "Revision planner", description: "Plans revision.", priority: "must" }),
        create(4, "FunctionalRequirement", FR("The system shall build a revision plan from uploaded notes.")),
        { op: "link", link_type: "part_of", from: "new:4", to: "new:3" },
        create(5, "SystemInput", { name: "Lecture notes", kind: "file", description: "PDF notes", example: null }),
        create(6, "SystemInput", { name: "Exam dates", kind: "user_action", description: "Dates entered by the student", example: null }),
        create(7, "SystemOutput", { name: "Revision plan", kind: "ui_view", description: "Day-by-day plan", delivered_to: [] }),
        create(8, "ProcessingStep", { name: "Plan", description: "Builds the plan.", consumes: ["new:5"], produces: ["new:7"], uses_ml: false }),
      ]));
      await ctx.progress(1, 1, "reconstruction written");
      return r.status === "committed" ? ok : { status: "failed" as const, reason: JSON.stringify(r) };
    },
  },
  "GENESIS.select_questions": {
    version: "0.0-test",
    run: async (ctx) => {
      await ctx.submit(proposal("GENESIS", [], {
        open_questions: [{ question: "Which exams does the student prepare for?", severity: "affects_section", about: ["PRB-001"], target_checkpoint: 1, route: "checkpoint" }],
      }));
      return ok;
    },
  },
  "GENESIS.apply_answers": { version: "0.0-test", run: async () => ok },
  "GENESIS.narratives": { version: "0.0-test", run: async () => ok },
};

/** The queue is shared by all projects (Workflow Spec 4); tests that claim jobs directly park other projects' jobs first. */
async function isolate(projectId: string) {
  await db.query(`UPDATE jobs SET status = 'cancelled' WHERE project_id <> $1 AND status IN ('queued', 'running')`, [projectId]);
}

async function jobsOf(projectId: string) {
  const { rows } = await db.query(`SELECT stage, engine, task, status, attempts FROM jobs WHERE project_id = $1 ORDER BY created_at, task`, [projectId]);
  return rows;
}

describe("Milestone 1: idea → Checkpoint 1 → Research", () => {
  it("runs Intake and Clarify, waits at CP1, applies the decision, and moves to Research", async () => {
    const { projectId } = await newProject(db);
    await intake(projectId);
    await startWorkflow(db, projectId);
    expect(await getWorkflow(db, projectId)).toMatchObject({ state: "Intake", status: "running" });

    expect(await drain(db, "w1", genesis)).toBe(3);
    expect(await getWorkflow(db, projectId)).toMatchObject({ state: "CP1", status: "waiting" });

    // G21 is acknowledgeable at CP1: the unused input became an OpenQuestion for CP1, not a failure.
    const questions = (await listActive(db, projectId, ["OpenQuestion"])).map((q) => q.payload);
    expect(questions.map((q) => q.question)).toEqual(
      expect.arrayContaining(["Which exams does the student prepare for?", "G21: Input SIN-002 is not used by any processing step."]),
    );
    expect(questions.find((q) => (q.question as string).startsWith("G21"))?.target_checkpoint).toBe(1);

    await decide(db, projectId, "CP1", { decision: "confirm", actor: userActor("u"), shown: ["PRB-001", "FR-001"], recommendation: "confirm" });
    expect(await getWorkflow(db, projectId)).toMatchObject({ state: "CP1", status: "running", decision: "confirm" });
    expect(await drain(db, "w1", genesis)).toBe(2);

    // Research's engines are not built yet: their jobs wait, honestly, instead of being faked.
    expect(await getWorkflow(db, projectId)).toMatchObject({ state: "Research", status: "running" });
    const research = (await jobsOf(projectId)).filter((j) => j.stage === "Research");
    expect(research.map((j) => `${j.engine}.${j.task}:${j.status}`).sort()).toEqual([
      "COGNITO.concepts_and_prerequisites:queued", "ORACLE.research:queued",
    ]);
    const { rows: log } = await db.query(`SELECT checkpoint, decision, differs_from_recommendation FROM checkpoint_decisions WHERE project_id = $1`, [projectId]);
    expect(log).toEqual([{ checkpoint: "CP1", decision: "confirm", differs_from_recommendation: false }]);
    const { rows: events } = await db.query(`SELECT type FROM workflow_events WHERE project_id = $1 AND type = 'task_progress'`, [projectId]);
    expect(events).toHaveLength(1);
  });

  it("goes back to Clarify on revise", async () => {
    const { projectId } = await newProject(db);
    await intake(projectId);
    await startWorkflow(db, projectId);
    await drain(db, "w1", genesis);
    await decide(db, projectId, "CP1", { decision: "revise", actor: userActor("u") });
    expect(await getWorkflow(db, projectId)).toMatchObject({ state: "Clarify", status: "running" });
  });

  it("does not leave Intake while a blocking gate fails", async () => {
    const { projectId } = await newProject(db);
    await intake(projectId);
    await startWorkflow(db, projectId);
    await drain(db, "w1", { "GENESIS.classify": { version: "0", run: async () => ok } }); // classifies nothing
    expect(await getWorkflow(db, projectId)).toMatchObject({ state: "Intake", status: "incomplete" });
    expect((await getWorkflow(db, projectId))!.status_reason).toMatch(/CTX_TYPES/);
  });

  it("waits for the user when the idea must be restated (D21), then resumes", async () => {
    const { projectId } = await newProject(db);
    await intake(projectId);
    await startWorkflow(db, projectId);
    let calls = 0;
    const h: HandlerRegistry = {
      "GENESIS.classify": {
        version: "0",
        run: async (ctx) => (calls++ === 0 ? { status: "needs_user", message: "Please restate the idea in English." } : classify(ctx)),
      },
    };
    await drain(db, "w1", h);
    expect(await getWorkflow(db, projectId)).toMatchObject({ state: "Intake", status: "waiting_input", status_reason: "Please restate the idea in English." });
    await resumeWithInput(db, projectId);
    await drain(db, "w1", h);
    expect(await getWorkflow(db, projectId)).toMatchObject({ state: "Clarify" });
  });
});

describe("failure and retry paths (Workflow Spec 7)", () => {
  it("retries a failing task up to 3 attempts, then marks the stage incomplete; retry resumes from the failed task", async () => {
    const { projectId } = await newProject(db);
    await intake(projectId);
    await startWorkflow(db, projectId);
    let fail = true;
    const h: HandlerRegistry = {
      "GENESIS.classify": { version: "0", run: async (ctx) => (fail ? { status: "failed", reason: "model unavailable" } : classify(ctx)) },
    };
    expect(await drain(db, "w1", h)).toBe(3);
    expect(await getWorkflow(db, projectId)).toMatchObject({ state: "Intake", status: "incomplete" });
    expect((await getWorkflow(db, projectId))!.status_reason).toMatch(/GENESIS classify: model unavailable/);
    fail = false;
    await retryStage(db, projectId);
    await drain(db, "w1", h);
    expect(await getWorkflow(db, projectId)).toMatchObject({ state: "Clarify" });
  });

  it("times a task out at its limit and retries it", async () => {
    const { projectId } = await newProject(db);
    await intake(projectId);
    await startWorkflow(db, projectId);
    await db.query(`UPDATE jobs SET timeout_ms = 50 WHERE project_id = $1`, [projectId]);
    let first = true;
    const h: HandlerRegistry = {
      "GENESIS.classify": {
        version: "0",
        run: async (ctx) => {
          if (first) {
            first = false;
            return new Promise(() => {}); // never answers
          }
          return classify(ctx);
        },
      },
    };
    await runOnce(db, "w1", h);
    const [job] = await jobsOf(projectId);
    expect(job).toMatchObject({ status: "queued", attempts: 1 });
    await drain(db, "w1", h);
    expect(await getWorkflow(db, projectId)).toMatchObject({ state: "Clarify" });
  });

  it("re-queues a job whose worker stopped responding, and ignores that worker's late result", async () => {
    const { projectId } = await newProject(db);
    await intake(projectId);
    await startWorkflow(db, projectId);
    await isolate(projectId);
    const job = (await claimJob(db, "crashed", ["GENESIS.classify"]))!;
    await db.query(`UPDATE jobs SET lease_until = now() - interval '1 second' WHERE id = $1`, [job.id]);
    await requeueExpired(db);
    expect((await jobsOf(projectId))[0]).toMatchObject({ status: "queued" });
    const again = (await claimJob(db, "w2", ["GENESIS.classify"]))!;
    await completeJob(db, job, "crashed", { status: "succeeded" }); // late: dropped
    expect((await jobsOf(projectId))[0]).toMatchObject({ status: "running" });
    await completeJob(db, again, "w2", { status: "succeeded" });
    expect((await jobsOf(projectId))[0]).toMatchObject({ status: "succeeded" });
  });

  it("cancels a running stage: committed work stays, later proposals are discarded", async () => {
    const { projectId } = await newProject(db);
    await intake(projectId);
    await startWorkflow(db, projectId);
    await drain(db, "w1", { "GENESIS.classify": genesis["GENESIS.classify"]! });
    await isolate(projectId);
    let late: unknown;
    await runOnce(db, "w1", {
      "GENESIS.reconstruct": {
        version: "0",
        run: async (ctx) => {
          await cancelStage(db, projectId); // the user cancels while the task is running
          late = await ctx.submit(proposal("GENESIS", [create(1, "Problem", PROBLEM)]));
          return ok;
        },
      },
    });
    expect(late).toEqual({ status: "discarded" });
    expect(await getWorkflow(db, projectId)).toMatchObject({ state: "Clarify", status: "cancelled" });
    expect((await jobsOf(projectId)).at(-1)).toMatchObject({ task: "reconstruct", status: "cancelled" });
    expect((await getEntity(db, projectId, "CTX-001"))?.payload.project_types).toEqual(["web_app"]); // committed work stays
    expect(await listActive(db, projectId, ["Problem"])).toHaveLength(0);
  });
});

describe("queue (Workflow Spec 4)", () => {
  it("is idempotent: advancing again never duplicates jobs", async () => {
    const { projectId } = await newProject(db);
    await intake(projectId);
    await startWorkflow(db, projectId);
    await advance(db, projectId);
    await advance(db, projectId);
    expect(await jobsOf(projectId)).toHaveLength(1);
  });

  it("runs at most 3 tasks in parallel per project, and serves projects round-robin", async () => {
    await isolate("00000000-0000-0000-0000-000000000000");
    const a = (await newProject(db, "A")).projectId;
    const b = (await newProject(db, "B")).projectId;
    for (const p of [a, b]) {
      await db.query(`INSERT INTO workflow_state(project_id, state, status) VALUES ($1, 'Finalize', 'running')`, [p]);
      for (let i = 0; i < 4; i++) {
        await db.query(
          `INSERT INTO jobs(project_id, stage, run_number, task_group, engine, task, input_version, status, timeout_ms)
           VALUES ($1, 'Finalize', 1, 0, 'VERITAS', $2, 0, 'queued', 1000)`,
          [p, `t${i}`],
        );
      }
    }
    const tasks = ["t0", "t1", "t2", "t3"].map((t) => `VERITAS.${t}`);
    const order: string[] = [];
    for (let i = 0; i < 8; i++) {
      const j = await claimJob(db, "w", tasks);
      if (!j) break;
      order.push(j.project_id === a ? "A" : "B");
    }
    expect(order).toEqual(["A", "B", "A", "B", "A", "B"]);
  });

  it("moves a task's timeout back by the time it waited for the provider, never beyond the cap", async () => {
    const run = async (extendBy: number) => {
      const { projectId } = await newProject(db);
      await intake(projectId);
      await startWorkflow(db, projectId);
      await isolate(projectId);
      await db.query(`UPDATE jobs SET timeout_ms = 150, max_attempts = 1 WHERE project_id = $1`, [projectId]);
      const h: HandlerRegistry = {
        "GENESIS.classify": { version: "0", run: async (ctx) => {
          ctx.extendDeadline(extendBy);
          await new Promise((r) => setTimeout(r, 400));
          return classify(ctx);
        } },
      };
      await runOnce(db, "w1", h);
      const { rows } = await db.query(`SELECT status, error FROM jobs WHERE project_id = $1 AND task = 'classify'`, [projectId]);
      return rows[0];
    };
    expect(await run(1000)).toMatchObject({ status: "succeeded" });
    expect(await run(0)).toMatchObject({ status: "failed", error: "timed out after 150 ms" });
  });
});

