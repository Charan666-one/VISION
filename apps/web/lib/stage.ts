/** Plain-language names for workflow states and statuses (Workflow Spec 3 and 4). */
const STATE: Record<string, string> = {
  Intake: "Intake", Clarify: "Understanding", CP1: "Checkpoint 1", Research: "Research", Validate: "Validation",
  CP2: "Checkpoint 2", ScopeChange: "Scope change", Architect: "Architecture", MapAndQuantify: "Analysis", CP3: "Checkpoint 3",
  Evolve: "Exploration", Merge: "Merge", CP4: "Checkpoint 4", Refresh: "Refresh", Finalize: "Finalizing",
  FeasibilityReport: "Feasibility report", Render: "Rendering", Reopen: "Reopen", Ready: "Ready",
};

export function stateName(state: string) {
  return STATE[state] ?? state;
}

export function stageText(state: string, status: string): { label: string; tone: "cyan" | "muted" | "warning" | "error" | "success" } {
  const name = stateName(state);
  switch (status) {
    case "waiting":
      return { label: `Waiting for you · ${name}`, tone: "cyan" };
    case "running":
    case "queued":
      return { label: `${name} · running`, tone: "muted" };
    case "waiting_input":
      return { label: `${name} · needs your input`, tone: "warning" };
    case "incomplete":
      return { label: `${name} · stopped`, tone: "error" };
    case "paused_budget":
      return { label: `${name} · paused: budget`, tone: "warning" };
    case "cancelled":
      return { label: `${name} · cancelled`, tone: "muted" };
    default:
      return { label: `${name} · ${status}`, tone: state === "Ready" ? "success" : "muted" };
  }
}
