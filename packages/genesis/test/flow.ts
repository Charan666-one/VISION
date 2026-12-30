import { decide, drain, getWorkflow, listActive, startWorkflow, submitProposal, userActor, type Db, type HandlerRegistry } from "@vision/core";
import { create, inference, newProject, proposal } from "../../core/test/helpers";

/**
 * Brings a new project through GENESIS and an approved Checkpoint 1, so tests of later engines
 * start where they run: the workflow in Research with their jobs queued.
 */
export const REVISION_IDEA = "An app that helps university students plan revision from their lecture notes and exam dates. I am building it alone.";

export const TEST_CONTEXT = {
  name: null, one_line: null, purpose: "academic", deadline: null, team_size: 1, skill_level: "intermediate",
  hours_per_week: null, monthly_budget: null, project_types: [], enabled_packs: [],
};

/** `handlers` must be GENESIS's only, so the run stops with Research's jobs queued. */
export async function projectAtResearch(db: Db, handlers: HandlerRegistry, opts: { team?: { name_or_role: string; skills: string[] }[]; context?: Partial<typeof TEST_CONTEXT> } = {}) {
  const { projectId } = await newProject(db);
  const ops = [
    create(1, "Idea", { raw_text: REVISION_IDEA, submitted_at: new Date().toISOString() }, { ...inference, kind: "user_stated" }),
    create(2, "ProjectContext", { ...TEST_CONTEXT, ...opts.context }, { ...inference, kind: "user_stated" }),
    ...(opts.team ?? []).map((t, i) => create(3 + i, "TeamMember", { ...t, hours_per_week: null }, { ...inference, kind: "user_stated" })),
  ];
  const r = await submitProposal(db, { projectId, writer: "user", producedBy: userActor("u"), origin: "user_edit" }, proposal("user", ops));
  if (r.status !== "committed") throw new Error(`intake rejected: ${JSON.stringify(r)}`);
  await startWorkflow(db, projectId);
  await onlyThis(db, projectId);
  await drain(db, "w-setup", handlers);
  const active = await listActive(db, projectId);
  await decide(db, projectId, "CP1", { decision: "confirm", actor: userActor("u"), shown: active.map((e) => e.key), recommendation: "confirm" });
  await onlyThis(db, projectId);
  // The decision tasks (apply answers, narratives §1–§6); the GENESIS-only handlers stop at Research.
  await drain(db, "w-setup", handlers);
  return { projectId, workflow: (await getWorkflow(db, projectId))! };
}

/** Only this project's jobs run (the queue is shared across a test file's projects). */
export async function onlyThis(db: Db, projectId: string) {
  await db.query(`UPDATE jobs SET status = 'cancelled' WHERE project_id <> $1 AND status = 'queued'`, [projectId]);
}
