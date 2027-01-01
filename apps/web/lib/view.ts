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

export interface ExcerptView {
  key: string;
  quote: string;
  location: string | null;
  sourceKey: string;
  sourceTitle: string;
  url: string | null;
}

export interface EngineRun {
  engine: string;
  task: string;
  status: string;
  error: string | null;
  /** Real progress events, in order (Workflow Spec 4). */
  steps: { done: number; total: number; label: string }[];
}

export interface ResearchView {
  runs: EngineRun[];
  concepts: { key: string; name: string; explanation: string; whyItMatters: string; difficulty: string; requiredBy: string[]; mark: Mark }[];
  glossary: { key: string; term: string; definition: string }[];
  prerequisites: { key: string; skill: string; level: string; teamHasIt: string; effort: { low: number; likely: number; high: number; unit: string } | null; requiredBy: string[] }[];
  skillsQuestion: { key: string; question: string; state: string } | null;
  coverage: { key: string; category: string; status: string; resultCount: number; queries: string[]; note: string | null; noEvidence: boolean; searchedAt: string }[];
  solutions: { key: string; name: string; kind: string; description: string; strengths: string[]; weaknesses: string[]; overlap: string; url: string | null; confidence: string; excerpts: ExcerptView[] }[];
  approaches: { key: string; name: string; description: string; typicalUse: string; pros: string[]; cons: string[]; excerpts: ExcerptView[] }[];
  limitations: { key: string; statement: string; appliesTo: string; appliesToName: string; excerpts: ExcerptView[] }[];
  sources: { key: string; title: string; type: string; tier: number | null; url: string; year: number | null; venue: string | null; authors: string[]; signals: Record<string, unknown>; excerpts: ExcerptView[] }[];
  dropped: { adapter: string; url: string | null; outcome: string; note: string | null }[];
  searches: { adapter: string; query: string | null; outcome: string; note: string | null }[];
}

export interface ValidationView {
  runs: EngineRun[];
  verdict: { key: string; verdict: "proceed" | "proceed_with_changes" | "reconsider"; reasoning: string; requiredChanges: string[]; confidence: string; basis: string | null } | null;
  /** The decision VISION pre-selects from the verdict (Workflow Spec 5.2). */
  recommendation: "proceed" | "accept_changes" | "reshape" | null;
  findings: { key: string; dimension: string; finding: string; effect: string; confidence: string; excerpts: ExcerptView[] }[];
  risks: { key: string; statement: string; category: string; likelihood: number | null; impact: number | null; score: number | null; mitigation: string | null; contingency: string | null; affects: string[] }[];
  differentiation: { key: string; statement: string; strength: string; comparedTo: { key: string; name: string }[] }[];
  effort: { key: string; low: number; likely: number; high: number; expected: number; notes: string | null; confidence: string; assumptions: { key: string; statement: string }[] } | null;
  available: { low: number; likely: number; high: number; weeks: number } | null;
  assumptions: { key: string; statement: string; status: string; note: string | null; impact: string }[];
  questions: { key: string; question: string; raisedBy: string; about: string[]; state: string }[];
  highOverlap: { key: string; name: string }[];
  coverageGaps: { category: string; status: string; note: string | null }[];
  decided: { decision: string; at: string; differs: boolean } | null;
}

export type Range = { low: number; likely: number; high: number; unit: string };
export type Ref = { key: string; name: string };

export interface DecisionView {
  key: string;
  question: string;
  rationale: string | null;
  status: string;
  recommended: string | null;
  chosen: string | null;
  decidedBy: string | null;
  /** QUANTUM's note: the weighted totals and any tie. */
  scoringNote: string | null;
  criteria: { key: string; name: string; description: string; weight: number | null }[];
  options: { key: string; name: string; category: string; description: string; maturity: string; learningCost: string; license: string | null; total: number | null; scores: Record<string, { value: number; justification: string }> }[];
  constrainedBy: Ref[];
}

export interface DiagramView {
  id: string;
  title: string;
  description: string;
  mermaid: string;
  er: boolean;
  nodes: number;
  edges: number;
  table: { columns: string[]; rows: string[][] };
}

export interface ImpactView {
  key: string;
  affected: Ref[];
  /** Hours added (positive) or removed (negative); null when not computed. */
  effortDelta: Range | null;
  risks: { key: string | null; statement: string; change: string }[];
  scores: { decision: string; question: string; from: Ref | null; to: Ref; fromTotal: number | null; toTotal: number | null }[];
  basis: string;
  summary: string | null;
}

export type ProposalState = "proposed" | "adopted" | "rejected" | "deferred";

export interface VariantView {
  key: string;
  name: string;
  description: string;
  tradeoffs: string[];
  state: ProposalState;
  changes: { kind: "choose" | "remove" | "change" | "add"; label: string; context: string | null; note: string; effort: Range | null }[];
  impact: ImpactView | null;
}

export interface EnhancementView {
  key: string;
  title: string;
  description: string;
  category: string;
  scope: "must_for_deadline" | "stretch" | "future_work";
  state: ProposalState;
  touches: Ref[];
  effort: Range;
  impact: ImpactView | null;
}

/** Checkpoint 4 (Workflow Spec 3): EVOLVE's proposals with the impact CORE computed. */
export interface EvolutionView {
  runs: EngineRun[];
  variant: VariantView | null;
  enhancements: EnhancementView[];
  effort: (Range & { pert: number }) | null;
  available: { low: number; likely: number; high: number; weeks: number } | null;
  narratives: { section: number; text: string }[];
  decided: boolean;
}

/** Finalize (Workflow Spec 3): the roadmap, the test strategy and the open questions. */
export interface FinalizeView {
  runs: EngineRun[];
  milestones: { key: string; name: string; goal: string; sequence: number; targetDate: string | null; demonstrable: boolean; packages: { key: string; name: string; description: string; covers: Ref[]; after: Ref[]; effort: Range | null }[] }[];
  /** NEXUS's computed deadline fit, the first line of §26. */
  fit: string | null;
  overrun: boolean;
  tests: { key: string; level: string; description: string; method: string; exitCriterion: string; verifies: Ref[] }[];
  /** VERITAS's computed coverage line, the first line of §27. */
  coverage: string | null;
  unverified: Ref[];
  risks: { key: string; statement: string; score: number | null; mitigation: string | null }[];
  narratives: { section: number; text: string }[];
}

export interface ArchitectureView {
  diagrams: DiagramView[];
  runs: EngineRun[];
  components: { key: string; name: string; kind: string; purpose: string; external: boolean; responsibilities: string[]; implements: Ref[]; hostedOn: Ref[]; effort: Range | null; refines: Ref[] }[];
  interfaces: { key: string; name: string; style: string; provider: Ref; consumers: Ref[]; operations: { name: string; purpose: string; inputs: string; outputs: string; errors: string | null }[] }[];
  entities: { key: string; name: string; description: string; attributes: { name: string; type: string; required: boolean; description: string | null }[]; identifier: string[]; associations: { target: Ref; cardinality: string; description: string | null }[] }[];
  stores: { key: string; name: string; kind: string; holds: Ref[]; usedBy: Ref[]; rationale: string }[];
  infrastructure: { key: string; name: string; kind: string; description: string; sizing: string | null; hosts: Ref[]; cost: (Range & { notes: string | null }) | null }[];
  dependencies: { key: string; from: Ref; to: Ref; kind: string; strength: string; rationale: string }[];
  flows: { key: string; from: Ref; to: Ref; carries: Ref[]; description: string; trigger: string | null; frequency: string | null; sensitive: boolean }[];
  decisions: DecisionView[];
  effort: (Range & { expected: number; notes: string | null; key: string }) | null;
  monthlyCost: (Range & { notes: string | null; key: string }) | null;
  available: { low: number; likely: number; high: number; weeks: number } | null;
  questions: { key: string; question: string; raisedBy: string; about: string[]; state: string }[];
  decided: { decision: string; at: string } | null;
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
  research: ResearchView;
  validation: ValidationView;
  architecture: ArchitectureView;
  evolution: EvolutionView;
  finalize: FinalizeView;
  /** Engines the current stage is waiting for that this version does not have yet. */
  waitingFor: string[];
  blueprint: BlueprintStatus;
}

/** HOLO's renders and the files made from them (D38). */
export interface BlueprintStatus {
  render: { number: number; modelVersion: number; createdAt: string; failedChecks: string[]; counts: Record<string, number> } | null;
  exports: ExportItem[];
}
export interface ExportItem {
  id: string;
  format: "pdf" | "docx" | "markdown";
  status: "queued" | "running" | "succeeded" | "failed";
  renderNumber: number;
  filename: string | null;
  size: number | null;
  error: string | null;
  requestedAt: string;
  finishedAt: string | null;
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
