import type { Writer } from "@vision/model";

/**
 * The workflow as data (Workflow Spec 2–3). Tests check these tables against the approved
 * state diagram, so the code cannot drift from WORKFLOW_SPEC.md.
 */

export const STAGES = [
  "Intake", "Clarify", "Research", "Validate", "ScopeChange", "Architect", "MapAndQuantify", "Evolve",
  "Merge", "Refresh", "Finalize", "FeasibilityReport", "Render", "Reopen",
] as const;
export const CHECKPOINTS = ["CP1", "CP2", "CP3", "CP4"] as const;
export const TERMINAL = ["Ready"] as const;

export type Stage = (typeof STAGES)[number];
export type Checkpoint = (typeof CHECKPOINTS)[number];
export type WorkflowState = Stage | Checkpoint | (typeof TERMINAL)[number];

export const isCheckpoint = (s: string): s is Checkpoint => (CHECKPOINTS as readonly string[]).includes(s);

/** Event → next state. A stage's single exit event is "complete". */
export const TRANSITIONS: Record<WorkflowState, Record<string, WorkflowState>> = {
  Intake: { complete: "Clarify" },
  Clarify: { complete: "CP1" },
  CP1: { revise: "Clarify", confirm: "Research" },
  Research: { complete: "Validate" },
  Validate: { complete: "CP2" },
  CP2: { reshape: "Clarify", accept_changes: "ScopeChange", proceed: "Architect", stop: "FeasibilityReport" },
  ScopeChange: { complete: "Architect" },
  Architect: { complete: "MapAndQuantify" },
  MapAndQuantify: { complete: "CP3" },
  CP3: { change: "Refresh", decide: "Evolve" },
  Evolve: { complete: "CP4" },
  CP4: { adopt: "Merge", done: "Finalize" },
  Merge: { complete: "Refresh" },
  // Refresh picks its exit by the stop rule (Workflow Spec 6.2).
  Refresh: { decisions_affected: "CP3", complete: "Finalize" },
  Finalize: { complete: "Render" },
  FeasibilityReport: { complete: "Render" },
  Render: { complete: "Ready" },
  Ready: { reopen: "Reopen" },
  Reopen: { to_cp1: "CP1", to_cp2: "CP2", to_cp3: "CP3", to_cp4: "CP4" },
};

export interface TaskSpec {
  engine: Writer | "HOLO";
  task: string;
  /** Expected duration; the timeout is 3× this (Workflow Spec 4). */
  expectedMs: number;
}

const t = (engine: TaskSpec["engine"], task: string, expectedMs = 60_000): TaskSpec => ({ engine, task, expectedMs });

/** Each stage's tasks: groups run in order, tasks inside a group run in parallel (Workflow Spec 3). */
export const STAGE_TASKS: Partial<Record<Stage, TaskSpec[][]>> = {
  Intake: [[t("GENESIS", "classify", 15_000)]],
  Clarify: [[t("GENESIS", "reconstruct", 30_000)], [t("GENESIS", "select_questions", 15_000)]],
  Research: [[t("COGNITO", "concepts_and_prerequisites"), t("ORACLE", "research", 180_000)]],
  Validate: [
    [t("VERITAS", "check_claims"), t("COGNITO", "link_resources")],
    [t("VERITAS", "validation_pass_1")],
    [t("QUANTUM", "validate", 30_000)],
    [t("VERITAS", "verdict_and_narratives")],
  ],
  ScopeChange: [[t("GENESIS", "apply_required_changes", 30_000)]],
  Architect: [
    [t("ATLAS", "decompose")],
    [t("ATLAS", "interfaces_and_data")],
    [t("ATLAS", "technology_and_decisions")],
    [t("ATLAS", "infrastructure_and_narratives")],
  ],
  MapAndQuantify: [[t("NEXUS", "relations")], [t("QUANTUM", "estimates_and_scoring")]],
  Evolve: [[t("EVOLVE", "alternative_architecture"), t("EVOLVE", "enhancements")], [t("CORE", "impact_reports", 10_000)], [t("EVOLVE", "summaries")]],
  Merge: [[t("CORE", "merge", 10_000)]],
  Finalize: [
    [t("VERITAS", "finalize"), t("NEXUS", "roadmap"), t("COGNITO", "refresh")],
    // Spec: "every owner refreshes its stale narratives; GENESIS refreshes §1". Staleness is not built, so only §1 (D36).
    [t("GENESIS", "refresh_overview", 30_000)],
    [t("CORE", "audit", 10_000)],
  ],
  FeasibilityReport: [[t("CORE", "mark_design_sections_na", 5_000)], [t("VERITAS", "feasibility_questions")], [t("CORE", "audit_feasibility", 10_000)]],
  Render: [[t("HOLO", "render", 30_000)]],
};

/** Work run inside a checkpoint after a decision, before the state moves on (Workflow Spec 3.1). */
export const DECISION_TASKS: Partial<Record<Checkpoint, Partial<Record<string, TaskSpec[][]>>>> = {
  CP1: { confirm: [[t("GENESIS", "apply_answers", 30_000)], [t("GENESIS", "narratives", 30_000)]] },
};

/** Gates checked before leaving a stage (Workflow Spec 3). Intake's own rule is "IDEA_MIN". */
export const EXIT_GATES: Partial<Record<Stage, string[]>> = {
  Intake: ["IDEA_MIN", "CTX_TYPES"],
  Clarify: ["G21"],
  Validate: ["G9", "G12", "G13", "G19"],
  ScopeChange: ["G19"],
  Architect: ["G1", "G2", "G3", "G22"],
  MapAndQuantify: ["G4", "G6", "G7", "G8"],
  Finalize: ["G1", "G2", "G3", "G4", "G5", "G6", "G7", "G8", "G9", "G10", "G11", "G12", "G13", "G14", "G15", "G16", "G17", "G18", "G19", "G20", "G21", "G22"],
};

/** Workflow Spec 4: at most 3 tasks in parallel per project; leases expire after 2 minutes. */
export const MAX_PARALLEL_PER_PROJECT = 3;
export const LEASE_MS = 120_000;
