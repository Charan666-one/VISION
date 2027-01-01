import "server-only";
import { costSummary, getWorkflow, listActive, listRelations, type StoredEntity, type StoredRelation } from "@vision/core";
import { splitQuestion } from "@vision/genesis";
import { BUILT_TASKS } from "@vision/worker";
import { db } from "./db";
import { availableHours, pert } from "@vision/engine-kit";
import { architectureDiagrams, toMermaid, toTable, type BlueprintDocument } from "@vision/holo";
import { latestRender, listExports } from "@vision/holo/store";
import type { ArchitectureView, BlueprintStatus, Check, EvolutionView, FinalizeView, Range, Ref, ImpactView, ProposalState, DecisionView, EngineRun, ExcerptView, Item, Mark, Narrative, ProjectSummary, ProjectView, Question, ResearchView, StageStatus, UnderstandingStep, ValidationView, WorkflowView } from "../view";

/** Types the research view shows (COGNITO and ORACLE); the perception view leaves them out. */
const EVOLVE_TYPES = ["ArchitectureVariant", "Enhancement", "ImpactReport"];
const ARCH_TYPES = [...EVOLVE_TYPES, "Component", "Responsibility", "Interface", "DataEntity", "DataStore", "InfrastructureElement", "TechnologyOption", "Decision", "Criterion", "Score", "Dependency", "DataFlow"];
const RESEARCH_TYPES = ["FeasibilityFinding", "FeasibilityVerdict", "DifferentiationPoint", "Risk", "Estimate", "Concept", "Prerequisite", "GlossaryTerm", "Source", "SourceExcerpt", "ResearchCoverage", "ExistingSolution", "Approach", "Limitation", "Dataset"];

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

  const shown = active.filter((e) => !["Idea", "OpenQuestion", "SectionNarrative", "ProjectContext", ...RESEARCH_TYPES, ...ARCH_TYPES].includes(e.type));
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
    research: await researchView(projectId, active, liveRels, openAbout),
    validation: await validationView(projectId, active, liveRels),
    architecture: await architectureView(projectId, active, liveRels),
    evolution: await evolutionView(projectId, active, (PHASE[w?.state ?? "Intake"] ?? 0) >= 4),
    finalize: await finalizeView(projectId, active, liveRels),
    waitingFor: await waitingFor(projectId, w?.state ?? null),
    blueprint: await blueprintStatus(projectId),
  };
}

async function blueprintStatus(projectId: string): Promise<BlueprintStatus> {
  const { rows: [r] } = await db().query<{ render_number: number; model_version: number; created_at: Date; checks: { id: string; ok: boolean }[]; counts: Record<string, number> }>(
    `SELECT render_number, model_version, created_at, checks, document->'counts' AS counts FROM renders WHERE project_id = $1 ORDER BY render_number DESC LIMIT 1`, [projectId]);
  const { rows: nums } = await db().query<{ id: string; render_number: number }>(`SELECT id, render_number FROM renders WHERE project_id = $1`, [projectId]);
  const num = new Map(nums.map((x) => [x.id, x.render_number]));
  return {
    render: r ? { number: r.render_number, modelVersion: r.model_version, createdAt: r.created_at.toISOString(), failedChecks: r.checks.filter((c) => !c.ok).map((c) => c.id), counts: r.counts } : null,
    exports: (await listExports(db(), projectId)).map((e) => ({ id: e.id, format: e.format, status: e.status, renderNumber: num.get(e.render_id) ?? 0, filename: e.filename, size: e.size, error: e.error,
      requestedAt: e.requested_at.toISOString(), finishedAt: e.finished_at?.toISOString() ?? null })),
  };
}

/** The latest render's document model, for the Blueprint reader (only loaded on that screen). */
export async function blueprintDocument(projectId: string): Promise<BlueprintDocument | null> {
  return (await latestRender(db(), projectId))?.document ?? null;
}

async function finalizeView(projectId: string, active: StoredEntity[], rels: StoredRelation[]): Promise<FinalizeView> {
  const byKey = new Map(active.map((e) => [e.key, e]));
  const of = (t: string) => active.filter((e) => e.type === t).sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
  const ref = (k: unknown): Ref => {
    const e = byKey.get(String(k));
    return { key: String(k), name: e ? String(p(e).name ?? p(e).statement ?? p(e).description ?? k) : String(k) };
  };
  const effortOf = (k: string) => {
    const e = of("Estimate").find((x) => p(x).subject === k && p(x).quantity === "effort_hours");
    return e ? (p(e).range as Range) : null;
  };
  const sum = (rs: (Range | null)[]): Range | null => {
    const got = rs.filter((r): r is Range => r !== null);
    return got.length === rs.length && got.length ? { low: got.reduce((a, r) => a + r.low, 0), likely: got.reduce((a, r) => a + r.likely, 0), high: got.reduce((a, r) => a + r.high, 0), unit: "hours" } : null;
  };
  const wps = of("WorkPackage");
  const milestones = of("Milestone").sort((a, b) => Number(p(a).sequence) - Number(p(b).sequence)).map((m) => ({
    key: m.key, name: String(p(m).name), goal: String(p(m).goal), sequence: Number(p(m).sequence), targetDate: (p(m).target_date as string | null) ?? null, demonstrable: p(m).demonstrable === true,
    packages: wps.filter((w) => p(w).milestone === m.key).map((w) => {
      const covers = (p(w).covers as string[]) ?? [];
      return { key: w.key, name: String(p(w).name), description: String(p(w).description), covers: covers.map(ref), after: rels.filter((r) => r.link_type === "precedes" && r.to_key === w.key).map((r) => ref(r.from_key)), effort: sum(covers.map(effortOf)) };
    }),
  }));
  const nar = (n: number) => of("SectionNarrative").find((x) => p(x).section === n);
  const firstLine = (n: number, prefix: string) => {
    const t = nar(n) ? String(p(nar(n)!).text) : "";
    return t.startsWith(prefix) ? t.split("\n")[0]!.slice(prefix.length) : null;
  };
  const verified = new Set(rels.filter((r) => r.link_type === "verifies").map((r) => r.to_key));
  const runs = await stageRuns(projectId, "Finalize");
  const ORDER = ["finalize", "roadmap", "refresh", "refresh_overview", "audit"];
  runs.sort((a, b) => ORDER.indexOf(a.task) - ORDER.indexOf(b.task));
  return {
    runs,
    milestones,
    fit: firstLine(26, "Deadline fit: "),
    overrun: of("OpenQuestion").some((q) => p(q).state === "open" && String(p(q).question).startsWith("Deadline overrun:")),
    tests: of("TestStrategyItem").map((t) => ({
      key: t.key, level: String(p(t).level), description: String(p(t).description), method: String(p(t).method), exitCriterion: String(p(t).exit_criterion),
      verifies: rels.filter((r) => r.link_type === "verifies" && r.from_key === t.key).map((r) => ref(r.to_key)),
    })),
    coverage: firstLine(27, "Coverage: "),
    unverified: [...of("FunctionalRequirement"), ...of("NonFunctionalRequirement")].filter((r) => p(r).priority === "must" && !verified.has(r.key)).map((r) => ref(r.key)),
    risks: of("Risk").map((r) => ({ key: r.key, statement: String(p(r).statement), score: (p(r).score as number | null) ?? null, mitigation: (p(r).mitigation as string | null) ?? null })).sort((a, b) => (b.score ?? 0) - (a.score ?? 0)),
    narratives: [23, 26, 27, 28].map(nar).filter((n): n is StoredEntity => !!n).map((n) => ({ section: Number(p(n).section), text: String(p(n).text) })),
  };
}

/** Queued jobs of the current stage whose task has no handler in this version (D28), as "ENGINE.task". */
async function waitingFor(projectId: string, state: string | null): Promise<string[]> {
  if (!state) return [];
  const { rows } = await db().query(
    `SELECT DISTINCT engine, task FROM jobs WHERE project_id = $1 AND stage = $2 AND status = 'queued'`,
    [projectId, state],
  );
  return rows.map((r) => `${r.engine}.${r.task}`).filter((t) => !BUILT_TASKS.includes(t)).sort();
}

async function stageRuns(projectId: string, stage: string): Promise<EngineRun[]> {
  const q = db();
  const { rows: jobs } = await q.query(
    `SELECT DISTINCT ON (engine, task) id, engine, task, status, error FROM jobs WHERE project_id = $1 AND stage = $2 ORDER BY engine, task, created_at DESC`,
    [projectId, stage],
  );
  const runs: EngineRun[] = [];
  for (const j of jobs) {
    const { rows: ev } = await q.query(
      `SELECT data FROM workflow_events WHERE project_id = $1 AND type = 'task_progress' AND data->>'job' = $2 ORDER BY id`,
      [projectId, j.id],
    );
    runs.push({ engine: j.engine, task: j.task, status: j.status, error: j.error, steps: ev.map((e) => ({ done: Number(e.data.done), total: Number(e.data.total), label: String(e.data.label) })) });
  }
  return runs;
}

const STEP_ORDER = ["check_claims", "link_resources", "validation_pass_1", "validate", "verdict_and_narratives"];

async function validationView(projectId: string, active: StoredEntity[], rels: StoredRelation[]): Promise<ValidationView> {
  const of = (t: string) => active.filter((e) => e.type === t).sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  const byKey = new Map(active.map((e) => [e.key, e]));
  const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
  const excerpt = (key: string): ExcerptView | null => {
    const x = byKey.get(key);
    if (!x) return null;
    const src = byKey.get(String(p(x).source));
    return { key, quote: String(p(x).quote), location: (p(x).location as string | null) ?? null, sourceKey: String(p(x).source), sourceTitle: src ? String(p(src).title) : String(p(x).source), url: src ? String(p(src).url) : null };
  };
  const v = of("FeasibilityVerdict")[0];
  const verdict = v ? (String(p(v).verdict) as NonNullable<ValidationView["verdict"]>["verdict"]) : null;
  const ctx = of("ProjectContext")[0];
  const est = of("Estimate").find((e) => p(e).quantity === "effort_hours" && byKey.get(String(p(e).subject))?.type === "ProjectContext");
  const range = est ? (p(est).range as { low: number; likely: number; high: number }) : null;
  const { rows: dec } = await db().query(
    `SELECT decision, decided_at, differs_from_recommendation FROM checkpoint_decisions WHERE project_id = $1 AND checkpoint = 'CP2' ORDER BY decided_at DESC, id DESC LIMIT 1`,
    [projectId],
  );
  const runs = (await stageRuns(projectId, "Validate")).sort((a, b) => STEP_ORDER.indexOf(a.task) - STEP_ORDER.indexOf(b.task));
  return {
    runs,
    verdict: v && verdict ? { key: v.key, verdict, reasoning: String(p(v).reasoning), requiredChanges: (p(v).required_changes as string[]) ?? [], confidence: v.confidence.level, basis: v.provenance.basis_note } : null,
    recommendation: verdict === "proceed" ? "proceed" : verdict === "proceed_with_changes" ? "accept_changes" : verdict === "reconsider" ? "reshape" : null,
    findings: of("FeasibilityFinding").map((e) => ({ key: e.key, dimension: String(p(e).dimension), finding: String(p(e).finding), effect: String(p(e).effect), confidence: e.confidence.level, excerpts: e.provenance.excerpt_refs.map(excerpt).filter((x): x is ExcerptView => x !== null) })),
    risks: of("Risk")
      .map((e) => ({ key: e.key, statement: String(p(e).statement), category: String(p(e).category), likelihood: (p(e).likelihood as number | null) ?? null, impact: (p(e).impact as number | null) ?? null, score: (p(e).score as number | null) ?? null, mitigation: (p(e).mitigation as string | null) ?? null, contingency: (p(e).contingency as string | null) ?? null, affects: rels.filter((r) => r.link_type === "affects" && r.from_key === e.key).map((r) => r.to_key) }))
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0)),
    differentiation: of("DifferentiationPoint").map((e) => ({ key: e.key, statement: String(p(e).statement), strength: String(p(e).strength), comparedTo: ((p(e).compared_to as string[]) ?? []).map((k) => ({ key: k, name: String(byKey.get(k)?.payload.name ?? k) })) })),
    effort: est && range ? { key: est.key, ...range, expected: pert(range), notes: (p(est).notes as string | null) ?? null, confidence: est.confidence.level, assumptions: est.provenance.assumption_refs.map((k) => ({ key: k, statement: String(byKey.get(k)?.payload.statement ?? k) })) } : null,
    available: ctx ? availableHours(ctx.payload as never) : null,
    assumptions: of("Assumption").map((e) => ({ key: e.key, statement: String(p(e).statement), status: String(p(e).status), note: (p(e).validation_note as string | null) ?? null, impact: String(p(e).impact_if_wrong) })),
    questions: active
      .filter((e) => e.type === "OpenQuestion" && p(e).target_checkpoint === 2)
      .map((e) => ({ key: e.key, question: String(p(e).question), raisedBy: String(p(e).raised_by ?? e.creator), about: (p(e).about as string[]) ?? [], state: String(p(e).state) })),
    highOverlap: of("ExistingSolution").filter((e) => p(e).overlap === "high").map((e) => ({ key: e.key, name: String(p(e).name) })),
    coverageGaps: of("ResearchCoverage").filter((e) => p(e).status !== "complete").map((e) => ({ category: String(p(e).category), status: String(p(e).status), note: (p(e).failure_note as string | null) ?? null })),
    decided: dec[0] ? { decision: dec[0].decision, at: new Date(dec[0].decided_at).toISOString(), differs: dec[0].differs_from_recommendation === true } : null,
  };
}

async function evolutionView(projectId: string, active: StoredEntity[], decided: boolean): Promise<EvolutionView> {
  const byKey = new Map(active.map((e) => [e.key, e]));
  const of = (t: string) => active.filter((e) => e.type === t).sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
  const label = (k: unknown) => {
    const e = byKey.get(String(k));
    return { key: String(k), name: e ? String(p(e).name ?? p(e).title ?? p(e).statement ?? p(e).question ?? k) : String(k) };
  };
  type R = { low: number; likely: number; high: number; unit: string };
  const impactOf = (subject: string): ImpactView | null => {
    const r = of("ImpactReport").find((x) => p(x).subject === subject);
    if (!r) return null;
    const x = p(r);
    return {
      key: r.key,
      affected: ((x.affected as string[]) ?? []).map(label),
      effortDelta: (x.effort_delta as R | null) ?? null,
      risks: ((x.risk_changes as { risk: string | null; change: string }[]) ?? []).map((c) => ({ key: c.risk, statement: c.risk ? label(c.risk).name : "", change: c.change })),
      scores: ((x.score_changes as { decision: string; from: string | null; to: string; from_total: number | null; to_total: number | null }[]) ?? []).map((c) => ({
        decision: c.decision, question: label(c.decision).name, from: c.from ? label(c.from) : null, to: label(c.to), fromTotal: c.from_total, toTotal: c.to_total,
      })),
      basis: String(x.basis_note ?? ""),
      summary: (x.summary as string | null) ?? null,
    };
  };
  const v = of("ArchitectureVariant")[0];
  const variant = v ? {
    key: v.key, name: String(p(v).name), description: String(p(v).description), tradeoffs: (p(v).tradeoffs as string[]) ?? [], state: p(v).decision_state as ProposalState,
    changes: ((p(v).changes as Record<string, unknown>[]) ?? []).map((c) => ({
      kind: c.kind as "choose" | "remove" | "change" | "add",
      label: c.kind === "choose" ? label(c.option).name : c.kind === "add" ? String(c.name) : label(c.component).name,
      context: c.kind === "choose" ? `${String(c.decision)} · ${label(c.decision).name}` : null,
      note: String(c.note ?? ""),
      effort: (c.effort_hours as R | undefined) ?? null,
    })),
    impact: impactOf(v.key),
  } : null;
  const enhancements = of("Enhancement").map((e) => ({
    key: e.key, title: String(p(e).title), description: String(p(e).description), category: String(p(e).category),
    scope: p(e).scope as "must_for_deadline" | "stretch" | "future_work", state: p(e).decision_state as ProposalState,
    touches: ((p(e).touches as string[]) ?? []).map(label), effort: p(e).effort_hours as R, impact: impactOf(e.key),
  }));
  const order = { must_for_deadline: 0, stretch: 1, future_work: 2 };
  enhancements.sort((a, b) => order[a.scope] - order[b.scope] || a.key.localeCompare(b.key, undefined, { numeric: true }));
  const ctx = of("ProjectContext")[0];
  const est = ctx && of("Estimate").find((x) => p(x).subject === ctx.key && p(x).quantity === "effort_hours");
  const er = est ? (p(est).range as R) : null;
  return {
    runs: await stageRuns(projectId, "Evolve"),
    variant,
    enhancements,
    effort: er ? { ...er, pert: pert(er) } : null,
    available: ctx ? availableHours(p(ctx) as never) : null,
    narratives: of("SectionNarrative").filter((n) => p(n).section === 24 || p(n).section === 25).map((n) => ({ section: Number(p(n).section), text: String(p(n).text) })).sort((a, b) => a.section - b.section),
    decided,
  };
}

async function architectureView(projectId: string, active: StoredEntity[], rels: StoredRelation[]): Promise<ArchitectureView> {
  const byKey = new Map(active.map((e) => [e.key, e]));
  const of = (t: string) => active.filter((e) => e.type === t).sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
  const ref = (k: unknown): { key: string; name: string } => {
    const e = byKey.get(String(k));
    return { key: String(k), name: e ? String(p(e).name ?? p(e).statement ?? p(e).question ?? k) : String(k) };
  };
  const out = (from: string, lt: string) => rels.filter((r) => r.from_key === from && r.link_type === lt).map((r) => r.to_key);
  const into = (to: string, lt: string) => rels.filter((r) => r.to_key === to && r.link_type === lt).map((r) => r.from_key);
  const estOf = (subject: string, quantity: string) => {
    const e = of("Estimate").find((x) => p(x).subject === subject && p(x).quantity === quantity);
    return e ? { ...(p(e).range as { low: number; likely: number; high: number; unit: string }), notes: (p(e).notes as string | null) ?? null, key: e.key } : null;
  };
  const ctx = of("ProjectContext")[0];
  const effort = ctx ? estOf(ctx.key, "effort_hours") : null;
  const scores = of("Score");
  const decisions: DecisionView[] = of("Decision").map((d) => {
    const criteria = of("Criterion").filter((c) => p(c).decision === d.key).map((c) => ({ key: c.key, name: String(p(c).name), description: String(p(c).description), weight: typeof p(c).weight === "number" ? (p(c).weight as number) : null }));
    const options = ((p(d).options as string[]) ?? []).map((k) => {
      const t = byKey.get(k);
      const sc: Record<string, { value: number; justification: string }> = {};
      for (const s of scores.filter((s) => p(s).decision === d.key && p(s).option === k)) sc[String(p(s).criterion)] = { value: Number(p(s).value), justification: String(p(s).justification) };
      const weighted = criteria.every((c) => c.weight !== null && sc[c.key]) && criteria.length ? Math.round(criteria.reduce((a, c) => a + c.weight! * sc[c.key]!.value, 0) * 100) / 100 : null;
      return { key: k, name: t ? String(p(t).name) : k, category: t ? String(p(t).category) : "", description: t ? String(p(t).description) : "", maturity: t ? String(p(t).maturity) : "", learningCost: t ? String(p(t).learning_cost) : "", license: t ? ((p(t).license as string | null) ?? null) : null, total: weighted, scores: sc };
    });
    return {
      key: d.key, question: String(p(d).question), rationale: (p(d).rationale as string | null) ?? null, status: String(p(d).status ?? "open"),
      recommended: (p(d).recommended as string | null) ?? null, chosen: (p(d).chosen as string | null) ?? null, decidedBy: (p(d).decided_by as string | null) ?? null,
      scoringNote: d.provenance.basis_note?.startsWith("Weighted totals") ? d.provenance.basis_note : null,
      criteria, options, constrainedBy: out(d.key, "constrained_by").map(ref),
    };
  });
  const { rows: dec } = await db().query(
    `SELECT decision, decided_at FROM checkpoint_decisions WHERE project_id = $1 AND checkpoint = 'CP3' ORDER BY decided_at DESC, id DESC LIMIT 1`,
    [projectId],
  );
  const runs = [...(await stageRuns(projectId, "Architect")), ...(await stageRuns(projectId, "MapAndQuantify"))];
  const ORDER = ["decompose", "interfaces_and_data", "technology_and_decisions", "infrastructure_and_narratives", "relations", "estimates_and_scoring"];
  runs.sort((a, b) => ORDER.indexOf(a.task) - ORDER.indexOf(b.task));
  const diagrams = architectureDiagrams(active, rels).map((d) => ({
    id: d.id, title: d.title, description: d.description, mermaid: toMermaid(d), er: !!d.er, nodes: d.nodes.length, edges: d.edges.length, table: toTable(d),
  }));
  return {
    runs,
    diagrams,
    components: of("Component").map((c) => ({
      key: c.key, name: String(p(c).name), kind: String(p(c).kind), purpose: String(p(c).purpose), external: p(c).is_external === true,
      responsibilities: of("Responsibility").filter((r) => p(r).component === c.key).map((r) => String(p(r).statement)),
      implements: out(c.key, "implements").map(ref), hostedOn: out(c.key, "hosted_on").map(ref), effort: estOf(c.key, "effort_hours"),
      refines: into(c.key, "refined_into").map(ref),
    })),
    interfaces: of("Interface").map((i) => ({ key: i.key, name: String(p(i).name), style: String(p(i).style), provider: ref(p(i).provider), consumers: ((p(i).consumers as string[]) ?? []).map(ref), operations: p(i).operations as ArchitectureView["interfaces"][number]["operations"] })),
    entities: of("DataEntity").map((d) => ({
      key: d.key, name: String(p(d).name), description: String(p(d).description), attributes: p(d).attributes as ArchitectureView["entities"][number]["attributes"], identifier: p(d).identifier as string[],
      associations: ((p(d).associations as { target: string; cardinality: string; description: string | null }[]) ?? []).map((a) => ({ target: ref(a.target), cardinality: a.cardinality, description: a.description })),
    })),
    stores: of("DataStore").map((s) => ({ key: s.key, name: String(p(s).name), kind: String(p(s).kind), holds: ((p(s).holds as string[]) ?? []).map(ref), usedBy: into(s.key, "reads_writes").map(ref), rationale: String(p(s).rationale) })),
    infrastructure: of("InfrastructureElement").map((i) => ({ key: i.key, name: String(p(i).name), kind: String(p(i).kind), description: String(p(i).description), sizing: (p(i).sizing as string | null) ?? null, hosts: into(i.key, "hosted_on").map(ref), cost: estOf(i.key, "monthly_cost") })),
    dependencies: of("Dependency").map((d) => ({ key: d.key, from: ref(p(d).from), to: ref(p(d).to), kind: String(p(d).kind), strength: String(p(d).strength), rationale: String(p(d).rationale) })),
    flows: of("DataFlow").map((f) => ({ key: f.key, from: ref(p(f).from), to: ref(p(f).to), carries: ((p(f).carries as string[]) ?? []).map(ref), description: String(p(f).description), trigger: (p(f).trigger as string | null) ?? null, frequency: (p(f).frequency as string | null) ?? null, sensitive: p(f).sensitive === true })),
    decisions,
    effort: effort ? { ...effort, expected: pert(effort) } : null,
    monthlyCost: ctx ? estOf(ctx.key, "monthly_cost") : null,
    available: ctx ? availableHours(ctx.payload as never) : null,
    questions: active
      .filter((e) => e.type === "OpenQuestion" && p(e).target_checkpoint === 3)
      .map((e) => ({ key: e.key, question: String(p(e).question), raisedBy: String(p(e).raised_by ?? e.creator), about: (p(e).about as string[]) ?? [], state: String(p(e).state) })),
    decided: dec[0] ? { decision: dec[0].decision, at: new Date(dec[0].decided_at).toISOString() } : null,
  };
}

async function researchView(projectId: string, active: StoredEntity[], rels: StoredRelation[], openAbout: Map<string, string[]>): Promise<ResearchView> {
  const q = db();
  const of = (t: string) => active.filter((e) => e.type === t).sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  const byKey = new Map(active.map((e) => [e.key, e]));
  const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
  const excerpt = (key: string): ExcerptView | null => {
    const x = byKey.get(key);
    if (!x) return null;
    const src = byKey.get(String(p(x).source));
    return { key, quote: String(p(x).quote), location: (p(x).location as string | null) ?? null, sourceKey: String(p(x).source), sourceTitle: src ? String(p(src).title) : String(p(x).source), url: src ? String(p(src).url) : null };
  };
  const cites = (e: StoredEntity) => e.provenance.excerpt_refs.map(excerpt).filter((x): x is ExcerptView => x !== null);
  const needs = (key: string) => rels.filter((r) => r.link_type === "requires_knowledge" && r.to_key === key).map((r) => r.from_key);

  const runs = await stageRuns(projectId, "Research");
  const { rows: log } = await q.query(
    `SELECT adapter, kind, query, url, outcome, note FROM research_log WHERE project_id = $1 AND job_id = (SELECT id FROM jobs WHERE project_id = $1 AND engine = 'ORACLE' ORDER BY created_at DESC LIMIT 1) ORDER BY id`,
    [projectId],
  );
  const oq = active.find((e) => e.type === "OpenQuestion" && (e.creator === "COGNITO" || String(e.payload.raised_by).startsWith("COGNITO")));

  return {
    runs,
    concepts: of("Concept").map((e) => ({ key: e.key, name: String(p(e).name), explanation: String(p(e).explanation), whyItMatters: String(p(e).why_it_matters), difficulty: String(p(e).difficulty), requiredBy: needs(e.key), mark: mark(e, new Set(openAbout.keys())) })),
    glossary: of("GlossaryTerm").map((e) => ({ key: e.key, term: String(p(e).term), definition: String(p(e).definition) })),
    prerequisites: of("Prerequisite").map((e) => ({ key: e.key, skill: String(p(e).skill), level: String(p(e).required_level), teamHasIt: String(p(e).team_has_it), effort: (p(e).learning_effort as ResearchView["prerequisites"][number]["effort"]) ?? null, requiredBy: needs(e.key) })),
    skillsQuestion: oq ? { key: oq.key, question: String(oq.payload.question), state: String(oq.payload.state) } : null,
    coverage: of("ResearchCoverage").map((e) => ({ key: e.key, category: String(p(e).category), status: String(p(e).status), resultCount: Number(p(e).result_count), queries: (p(e).queries as string[]) ?? [], note: (p(e).failure_note as string | null) ?? null, noEvidence: p(e).no_evidence_found === true, searchedAt: String(p(e).searched_at) }))
      .sort((a, b) => ["academic", "open_source", "commercial"].indexOf(a.category) - ["academic", "open_source", "commercial"].indexOf(b.category)),
    solutions: of("ExistingSolution").map((e) => ({ key: e.key, name: String(p(e).name), kind: String(p(e).kind), description: String(p(e).description), strengths: (p(e).strengths as string[]) ?? [], weaknesses: (p(e).weaknesses as string[]) ?? [], overlap: String(p(e).overlap), url: (p(e).url as string | null) ?? null, confidence: e.confidence.level, excerpts: cites(e) })),
    approaches: of("Approach").map((e) => ({ key: e.key, name: String(p(e).name), description: String(p(e).description), typicalUse: String(p(e).typical_use), pros: (p(e).pros as string[]) ?? [], cons: (p(e).cons as string[]) ?? [], excerpts: cites(e) })),
    limitations: of("Limitation").map((e) => {
      const t = byKey.get(String(p(e).applies_to));
      return { key: e.key, statement: String(p(e).statement), appliesTo: String(p(e).applies_to), appliesToName: t ? String(t.payload.name ?? t.key) : String(p(e).applies_to), excerpts: cites(e) };
    }),
    sources: of("Source").map((e) => ({
      key: e.key, title: String(p(e).title), type: String(p(e).source_type), tier: (p(e).credibility_tier as number | null) ?? null, url: String(p(e).url),
      year: (p(e).year as number | null) ?? null, venue: (p(e).venue as string | null) ?? null, authors: (p(e).authors as string[]) ?? [], signals: (p(e).signals as Record<string, unknown>) ?? {},
      excerpts: of("SourceExcerpt").filter((x) => p(x).source === e.key).map((x) => excerpt(x.key)!).filter(Boolean),
    })),
    dropped: log.filter((r) => String(r.outcome).startsWith("dropped")).map((r) => ({ adapter: r.adapter, url: r.url, outcome: r.outcome, note: r.note })),
    searches: log.filter((r) => r.kind === "search" && r.url === null).map((r) => ({ adapter: r.adapter, query: r.query, outcome: r.outcome, note: r.note })),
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

