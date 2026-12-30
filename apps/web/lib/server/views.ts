import "server-only";
import { costSummary, getWorkflow, listActive, listRelations, type StoredEntity, type StoredRelation } from "@vision/core";
import { splitQuestion } from "@vision/genesis";
import { db } from "./db";
import type { Check, Item, Mark, Narrative, ProjectSummary, ProjectView, Question, StageStatus, UnderstandingStep, WorkflowView } from "../view";

/** How far through the four checkpoints each workflow state is (D14). */
const PHASE: Record<string, number> = {
  Intake: 0, Clarify: 0, CP1: 0,
  Research: 1, Validate: 1, ScopeChange: 1, CP2: 1, FeasibilityReport: 1,
  Architect: 2, MapAndQuantify: 2, CP3: 2,
  Evolve: 3, Merge: 3, CP4: 3,
  Refresh: 4, Finalize: 4, Render: 4, Reopen: 4, Ready: 4,
};

export function workflowView(w: { state: string; status: string; status_reason: string | null } | null): WorkflowView {
  if (!w) return { state: "Intake", status: "queued", reason: null, checkpointsDone: 0, waitingCheckpoint: null };
  const waiting = w.state.startsWith("CP") && w.status === "waiting" ? w.state : null;
  return { state: w.state, status: w.status as StageStatus, reason: w.status_reason, checkpointsDone: PHASE[w.state] ?? 0, waitingCheckpoint: waiting };
}

export function title(e: StoredEntity): string {
  const p = e.payload;
  if (e.type === "Problem") return "Problem";
  return String(p.name ?? p.statement ?? p.description ?? p.question ?? p.raw_text ?? e.key);
}

function detail(e: StoredEntity): { detail: string; meta: string[] } {
  const p = e.payload as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  switch (e.type) {
    case "Problem":
      return { detail: s(p.statement), meta: [`Affects: ${s(p.affected_users)}`] };
    case "Objective":
      return { detail: "", meta: [s(p.priority)] };
    case "Outcome":
      return { detail: s(p.indicator), meta: [p.target ? `target ${s(p.target)}` : "", s(p.timeframe)].filter(Boolean) };
    case "UserPersona":
      return { detail: s(p.description), meta: [p.is_primary ? "primary" : "", `${s(p.technical_proficiency)} proficiency`].filter(Boolean) };
    case "Feature":
      return { detail: s(p.description), meta: [s(p.priority)] };
    case "FunctionalRequirement":
      return { detail: ((p.acceptance_criteria as string[]) ?? []).map((c) => `· ${c}`).join("\n"), meta: [s(p.priority)] };
    case "NonFunctionalRequirement":
      return { detail: s(p.metric), meta: [s(p.category), s(p.priority)] };
    case "Constraint":
      return { detail: "", meta: [s(p.category), p.hard ? "hard" : "soft"] };
    case "SystemInput":
    case "SystemOutput":
      return { detail: s(p.description), meta: [s(p.kind).replace(/_/g, " ")] };
    case "ProcessingStep":
      return { detail: s(p.description), meta: p.uses_ml ? ["uses ML"] : [] };
    case "ConceptualBlock":
      return { detail: s(p.role), meta: [] };
    case "Assumption":
      return { detail: "", meta: [`impact if wrong: ${s(p.impact_if_wrong)}`, s(p.origin) === "user_let_vision_assume" ? "you let VISION assume" : ""].filter(Boolean) };
    default:
      return { detail: "", meta: [] };
  }
}

function mark(e: StoredEntity, openAbout: Set<string>): Mark {
  if (e.status === "confirmed") return "confirmed";
  if (e.confidence.level === "low" || openAbout.has(e.key)) return "uncertain";
  if (e.provenance.kind === "user_stated") return "user";
  return "inferred";
}

const GATE = /^(G\d+): (.*)$/s;

function toItem(e: StoredEntity, byKey: Map<string, StoredEntity>, rels: StoredRelation[], openAbout: Map<string, string[]>): Item {
  const d = detail(e);
  const links = rels
    .filter((r) => r.from_key === e.key || r.to_key === e.key)
    .filter((r) => r.link_type !== "supersedes")
    .map((r) => {
      const out = r.from_key === e.key;
      const other = out ? r.to_key : r.from_key;
      const o = byKey.get(other);
      return { dir: out ? ("out" as const) : ("in" as const), type: r.link_type.replace(/^ref:/, ""), key: other, title: o ? title(o) : other };
    })
    .filter((l) => byKey.has(l.key));
  return {
    key: e.key,
    type: e.type,
    status: e.status,
    version: e.version,
    mark: mark(e, new Set(openAbout.keys())),
    title: title(e),
    detail: d.detail,
    meta: d.meta,
    payload: e.payload,
    provenanceKind: e.provenance.kind,
    basisNote: e.provenance.basis_note,
    confidence: e.confidence,
    assumptionRefs: e.provenance.assumption_refs,
    producedBy: { prompt_version: e.produced_by.prompt_version, model_id: e.produced_by.model_id, actor: e.produced_by.actor },
    userEdited: e.user_edited_fields,
    links,
    questions: openAbout.get(e.key) ?? [],
  };
}

export async function listProjects(ownerId: string): Promise<ProjectSummary[]> {
  const { rows } = await db().query(
    `SELECT p.id, p.title, p.created_at, w.state, w.status, w.updated_at,
            (SELECT e.payload->>'name' FROM entities e WHERE e.project_id = p.id AND e.type = 'ProjectContext' AND e.status IN ('proposed','confirmed','stale') LIMIT 1) AS name
       FROM projects p LEFT JOIN workflow_state w ON w.project_id = p.id
      WHERE p.owner_id = $1
      ORDER BY coalesce(w.updated_at, p.created_at) DESC`,
    [ownerId],
  );
  return rows.map((r) => ({
    id: r.id, title: r.title, name: r.name, state: r.state ?? "Intake", status: (r.status ?? "queued") as StageStatus,
    checkpointsDone: PHASE[r.state ?? "Intake"] ?? 0, updatedAt: new Date(r.updated_at ?? r.created_at).toISOString(),
  }));
}

export async function projectOwner(projectId: string): Promise<string | null> {
  const { rows } = await db().query(`SELECT owner_id FROM projects WHERE id = $1`, [projectId]);
  return rows[0]?.owner_id ?? null;
}

export async function projectView(projectId: string): Promise<ProjectView | null> {
  const q = db();
  const { rows: p } = await q.query(`SELECT id, title FROM projects WHERE id = $1`, [projectId]);
  if (!p[0]) return null;
  const [w, active, rels, cost] = await Promise.all([getWorkflow(q, projectId), listActive(q, projectId), listRelations(q, projectId), costSummary(q, projectId)]);
  const liveRels = rels.filter((r) => r.removed_version === null);
  const byKey = new Map(active.map((e) => [e.key, e]));

  const openQuestions = active.filter((e) => e.type === "OpenQuestion" && e.payload.state === "open");
  const openAbout = new Map<string, string[]>();
  for (const oq of openQuestions) for (const k of (oq.payload.about as string[]) ?? []) openAbout.set(k, [...(openAbout.get(k) ?? []), oq.key]);

  const questions: Question[] = [];
  const checks: Check[] = [];
  for (const oq of active.filter((e) => e.type === "OpenQuestion" && e.payload.target_checkpoint === 1)) {
    const text = String(oq.payload.question);
    const gate = GATE.exec(text);
    if (gate) {
      if (oq.payload.state === "open") checks.push({ key: oq.key, message: gate[2]!, about: (oq.payload.about as string[]) ?? [] });
      continue;
    }
    const { question, ifAssumed } = splitQuestion(text);
    questions.push({
      key: oq.key, question, ifAssumed, severity: String(oq.payload.severity), about: (oq.payload.about as string[]) ?? [],
      state: String(oq.payload.state), resolution: (oq.payload.resolution as string | null) ?? null,
    });
  }
  const order = { affects_verdict: 0, affects_section: 1, informational: 2 } as Record<string, number>;
  questions.sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3) || a.key.localeCompare(b.key, undefined, { numeric: true }));

  const shown = active.filter((e) => !["Idea", "OpenQuestion", "SectionNarrative", "ProjectContext"].includes(e.type));
  const ctx = active.find((e) => e.type === "ProjectContext") ?? null;
  const idea = active.filter((e) => e.type === "Idea").at(-1);
  const narratives: Narrative[] = active
    .filter((e) => e.type === "SectionNarrative")
    .map((e) => ({ key: e.key, section: e.payload.section as number, text: String(e.payload.text), status: e.status }))
    .sort((a, b) => a.section - b.section);

  return {
    id: projectId,
    title: p[0].title,
    idea: String(idea?.payload.raw_text ?? ""),
    workflow: workflowView(w),
    context: ctx ? toItem(ctx, byKey, liveRels, openAbout) : null,
    items: shown.map((e) => toItem(e, byKey, liveRels, openAbout)).sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true })),
    questions,
    checks,
    narratives,
    steps: await understandingSteps(projectId, active),
    cost: { usd: cost.reduce((s, c) => s + c.cost_usd, 0), calls: cost.reduce((s, c) => s + c.calls, 0) },
  };
}

/**
 * GENESIS Stage 2 (UX spec 9): each step is driven by a real job or progress event, and its
 * result line is counted from what was actually committed. No simulated timing.
 */
async function understandingSteps(projectId: string, active: StoredEntity[]): Promise<UnderstandingStep[]> {
  const { rows: jobs } = await db().query(
    `SELECT DISTINCT ON (task) id, task, status, error FROM jobs
      WHERE project_id = $1 AND engine = 'GENESIS' AND stage IN ('Intake', 'Clarify')
      ORDER BY task, created_at DESC`,
    [projectId],
  );
  const job = (t: string) => jobs.find((j) => j.task === t) as { id: string; status: string; error: string | null } | undefined;
  const rec = job("reconstruct");
  let progress = 0;
  if (rec) {
    const { rows } = await db().query(
      `SELECT max((data->>'done')::numeric) AS done FROM workflow_events WHERE project_id = $1 AND type = 'task_progress' AND data->>'job' = $2`,
      [projectId, rec.id],
    );
    progress = rec.status === "succeeded" ? 3 : Number(rows[0]?.done ?? 0);
  }
  const n = (t: string) => active.filter((e) => e.type === t).length;
  const plural = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
  const ctx = active.find((e) => e.type === "ProjectContext")?.payload;
  const types = ((ctx?.project_types as string[]) ?? []).map((t) => t.replace(/_/g, " "));

  const fromJob = (j: typeof rec, done: boolean): UnderstandingStep["state"] =>
    done ? "done" : !j ? "pending" : j.status === "failed" || j.status === "cancelled" ? "failed" : j.status === "running" || j.status === "queued" ? "active" : "pending";
  const cls = job("classify");
  const qs = job("select_questions");
  const recState = (stepDone: number): UnderstandingStep["state"] => {
    if (progress >= stepDone) return "done";
    if (!rec) return "pending";
    if (rec.status === "failed") return progress === stepDone - 1 ? "failed" : "pending";
    return progress === stepDone - 1 && (rec.status === "running" || rec.status === "queued") ? "active" : "pending";
  };
  return [
    { id: "domain", label: "Identifying the project domain", state: fromJob(cls, cls?.status === "succeeded"), result: cls?.status === "succeeded" ? [ctx?.name, types.join(" · ")].filter(Boolean).join(" · ") : null },
    { id: "intent", label: "Understanding the idea", state: recState(1), result: progress >= 1 ? `Problem identified · ${plural(n("Objective"), "objective")} · ${plural(n("UserPersona"), "user")}` : null },
    { id: "features", label: "Reconstructing features", state: recState(2), result: progress >= 2 ? `${plural(n("Feature"), "feature")} · ${plural(n("FunctionalRequirement"), "requirement")}` : null },
    { id: "system", label: "Mapping inputs, processing and outputs", state: recState(3), result: progress >= 3 ? `${plural(n("SystemInput"), "input")} · ${plural(n("ProcessingStep"), "step")} · ${plural(n("SystemOutput"), "output")} · ${plural(n("ConceptualBlock"), "block")}` : null },
    { id: "questions", label: "Choosing what to ask you", state: fromJob(qs, qs?.status === "succeeded"), result: qs?.status === "succeeded" ? plural(active.filter((e) => e.type === "OpenQuestion" && e.payload.state === "open" && e.payload.target_checkpoint === 1 && !GATE.test(String(e.payload.question))).length, "question") : null },
  ];
}

/** Events after `afterId`, for the live progress stream. */
export async function eventsAfter(projectId: string, afterId: number) {
  const { rows } = await db().query(`SELECT id, type, data, at FROM workflow_events WHERE project_id = $1 AND id > $2 ORDER BY id LIMIT 100`, [projectId, afterId]);
  return rows as { id: number; type: string; data: Record<string, unknown>; at: string }[];
}

export async function lastEventId(projectId: string): Promise<number> {
  const { rows } = await db().query(`SELECT coalesce(max(id), 0)::int AS id FROM workflow_events WHERE project_id = $1`, [projectId]);
  return rows[0].id;
}

