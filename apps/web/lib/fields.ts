/**
 * The fields a user edits or fills in at Checkpoint 1, per entity type. Shared by the forms and
 * the server actions. The Project Model schema still validates every value (Spec 12).
 */

export type FieldKind = "text" | "textarea" | "lines" | "select" | "boolean";

export interface FieldSpec {
  name: string;
  label: string;
  kind: FieldKind;
  options?: readonly string[];
  /** Empty → null instead of "" (nullable fields). */
  nullable?: boolean;
  max?: number;
  hint?: string;
}

const PRIORITY3 = ["must", "should", "could"] as const;
const PRIORITY4 = ["must", "should", "could", "wont"] as const;

export const FIELDS: Record<string, FieldSpec[]> = {
  ProjectContext: [
    { name: "name", label: "Project name", kind: "text", nullable: true, max: 80 },
    { name: "one_line", label: "One-line description", kind: "textarea", nullable: true, max: 200 },
  ],
  Problem: [
    { name: "statement", label: "Problem", kind: "textarea", max: 1500 },
    { name: "affected_users", label: "Who is affected", kind: "text", max: 300 },
    { name: "current_workarounds", label: "How they cope today", kind: "textarea", nullable: true, max: 1000 },
    { name: "impact", label: "Why it matters", kind: "textarea", max: 800 },
  ],
  Objective: [
    { name: "statement", label: "Objective", kind: "textarea", max: 300 },
    { name: "priority", label: "Priority", kind: "select", options: PRIORITY3 },
  ],
  Outcome: [
    { name: "description", label: "Outcome", kind: "textarea", max: 300 },
    { name: "indicator", label: "How it is measured", kind: "text", max: 200 },
    { name: "target", label: "Target", kind: "text", nullable: true, max: 120 },
    { name: "timeframe", label: "Timeframe", kind: "text", nullable: true, max: 80 },
  ],
  UserPersona: [
    { name: "name", label: "Name", kind: "text", max: 60 },
    { name: "description", label: "Description", kind: "textarea", max: 800 },
    { name: "goals", label: "Goals", kind: "lines", hint: "One per line", max: 200 },
    { name: "pain_points", label: "Pain points", kind: "lines", hint: "One per line", max: 200 },
    { name: "technical_proficiency", label: "Technical proficiency", kind: "select", options: ["low", "medium", "high"] },
    { name: "is_primary", label: "Primary user", kind: "boolean" },
  ],
  Feature: [
    { name: "name", label: "Feature", kind: "text", max: 100 },
    { name: "description", label: "Description", kind: "textarea", max: 400 },
    { name: "priority", label: "Priority", kind: "select", options: PRIORITY4 },
  ],
  FunctionalRequirement: [
    { name: "statement", label: "Requirement", kind: "textarea", max: 400, hint: "Behaviour, not technology: “The system shall …”" },
    { name: "priority", label: "Priority", kind: "select", options: PRIORITY4 },
    { name: "acceptance_criteria", label: "Acceptance criteria", kind: "lines", hint: "One per line; at least one", max: 300 },
    { name: "rationale", label: "Rationale", kind: "textarea", nullable: true, max: 400 },
  ],
  NonFunctionalRequirement: [
    { name: "statement", label: "Requirement", kind: "textarea", max: 400 },
    { name: "category", label: "Category", kind: "select", options: ["performance", "scalability", "availability", "security", "privacy", "usability", "accessibility", "maintainability", "portability", "cost", "compliance"] },
    { name: "metric", label: "Metric", kind: "text", nullable: true, max: 200 },
    { name: "priority", label: "Priority", kind: "select", options: PRIORITY4 },
  ],
  Constraint: [
    { name: "statement", label: "Constraint", kind: "textarea", max: 400 },
    { name: "category", label: "Category", kind: "select", options: ["time", "budget", "team", "skill", "technology", "platform", "legal", "data", "other"] },
    { name: "hard", label: "Hard limit (cannot be relaxed)", kind: "boolean" },
  ],
  SystemInput: [
    { name: "name", label: "Input", kind: "text", max: 100 },
    { name: "kind", label: "Kind", kind: "select", options: ["user_action", "file", "data_feed", "sensor_or_device", "external_api", "schedule", "other"] },
    { name: "description", label: "Description", kind: "textarea", max: 300 },
    { name: "example", label: "Example", kind: "text", nullable: true, max: 200 },
  ],
  SystemOutput: [
    { name: "name", label: "Output", kind: "text", max: 100 },
    { name: "kind", label: "Kind", kind: "select", options: ["ui_view", "file", "notification", "data_record", "api_response", "report", "other"] },
    { name: "description", label: "Description", kind: "textarea", max: 300 },
  ],
  ProcessingStep: [
    { name: "name", label: "Step", kind: "text", max: 100 },
    { name: "description", label: "What it does", kind: "textarea", max: 400 },
    { name: "uses_ml", label: "Uses machine learning", kind: "boolean" },
  ],
  ConceptualBlock: [
    { name: "name", label: "Block", kind: "text", max: 80 },
    { name: "role", label: "Role", kind: "textarea", max: 300 },
  ],
  Assumption: [
    { name: "statement", label: "Assumption", kind: "textarea", max: 400 },
    { name: "impact_if_wrong", label: "Impact if wrong", kind: "select", options: ["low", "medium", "high"] },
  ],
};

/** What a new item starts with before the user's values (fields the form does not show). */
export const DEFAULTS: Record<string, Record<string, unknown>> = {
  Objective: { priority: "should" },
  UserPersona: { goals: [], pain_points: [], technical_proficiency: "medium", is_primary: false },
  Feature: { priority: "should" },
  FunctionalRequirement: { priority: "should", rationale: null, acceptance_criteria: [] },
  Constraint: { category: "other", hard: false },
  SystemInput: { kind: "user_action", example: null },
  SystemOutput: { kind: "ui_view", delivered_to: [] },
};

/** The types a user can add at Checkpoint 1 (others are added through their parent, or by engines). */
export const ADDABLE = ["Objective", "UserPersona", "Feature", "FunctionalRequirement", "Constraint", "SystemInput", "SystemOutput"] as const;

export const TYPE_LABEL: Record<string, string> = {
  Problem: "Problem", Objective: "Objective", Outcome: "Outcome", UserPersona: "User", Feature: "Feature",
  FunctionalRequirement: "Requirement", NonFunctionalRequirement: "Quality requirement", Constraint: "Constraint",
  SystemInput: "Input", SystemOutput: "Output", ProcessingStep: "Processing step", ConceptualBlock: "Block",
  Assumption: "Assumption", ProjectContext: "Project context",
};

/** Turns form values into payload values, by field kind. */
export function parseValues(type: string, values: Record<string, string | boolean>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of FIELDS[type] ?? []) {
    if (!(f.name in values)) continue;
    const v = values[f.name];
    if (f.kind === "boolean") out[f.name] = v === true || v === "on" || v === "true";
    else if (f.kind === "lines") out[f.name] = String(v ?? "").split("\n").map((l) => l.replace(/^[·•\-*]\s*/, "").trim()).filter(Boolean);
    else {
      const t = String(v ?? "").trim();
      out[f.name] = t === "" && f.nullable ? null : t;
    }
  }
  return out;
}
