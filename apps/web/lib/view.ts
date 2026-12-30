/**
 * The shapes the screens render. Built on the server from the Project Model (lib/server/views.ts)
 * and passed to client components as plain data.
 */

/** The four provenance marks (UX spec 9, Stage 3). */
export type Mark = "user" | "inferred" | "confirmed" | "uncertain";

export interface ItemLink {
  /** "out": this item → other; "in": other → this item. */
  dir: "out" | "in";
  type: string;
  key: string;
  title: string;
}

export interface Item {
  key: string;
  type: string;
  status: string;
  version: number;
  mark: Mark;
  title: string;
  detail: string;
  meta: string[];
  payload: Record<string, unknown>;
  provenanceKind: string;
  basisNote: string | null;
  confidence: { level: string; justification: string };
  assumptionRefs: string[];
  producedBy: { prompt_version: string | null; model_id: string | null; actor: string };
  userEdited: string[];
  links: ItemLink[];
  /** Open questions about this item. */
  questions: string[];
}

export interface Question {
  key: string;
  question: string;
  ifAssumed: string | null;
  severity: string;
  about: string[];
  state: string;
  resolution: string | null;
}

export interface Check {
  key: string;
  message: string;
  about: string[];
}

export interface Narrative {
  key: string;
  section: number;
  text: string;
  status: string;
}

export type StageStatus = "queued" | "running" | "completed" | "incomplete" | "paused_budget" | "cancelled" | "waiting_input" | "waiting" | "decided";

export interface WorkflowView {
  state: string;
  status: StageStatus;
  reason: string | null;
  /** Checkpoints decided so far (0–4). */
  checkpointsDone: number;
  waitingCheckpoint: string | null;
}

export interface UnderstandingStep {
  id: string;
  label: string;
  state: "done" | "active" | "pending" | "failed";
  result: string | null;
}

export interface ProjectView {
  id: string;
  title: string;
  idea: string;
  workflow: WorkflowView;
  context: Item | null;
  items: Item[];
  questions: Question[];
  checks: Check[];
  narratives: Narrative[];
  steps: UnderstandingStep[];
  cost: { usd: number; calls: number };
}

export interface ProjectSummary {
  id: string;
  title: string;
  name: string | null;
  state: string;
  status: StageStatus;
  checkpointsDone: number;
  updatedAt: string;
}

/** What the server actions return to the forms that call them. */
export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };
