import { z } from "zod";
import { date, datetime, level3, opt, priority3, priority4, range, ref, str, txt } from "../primitives";

/**
 * Payload schemas for the entity types Milestone 1 needs (idea → Checkpoint 1, D26):
 * intent and context (Spec 5.1), requirements (5.2), GENESIS reconstruction (5.12),
 * Assumption (5.5) and the meta types (5.11).
 *
 * Fields owned by a writer other than the type's creator (rule R2, Engine Contracts 2.1)
 * are nullable or have an initial value, because the creator cannot fill them.
 */

export const PROJECT_TYPES = [
  "web_app",
  "mobile_app",
  "backend_api",
  "desktop_cli",
  "data_system",
  "classical_ml",
  "deep_learning",
  "llm_app",
] as const;

// --- 5.1 Intent and context ---

export const Idea = z.strictObject({
  raw_text: txt(8000),
  submitted_at: datetime(),
});

export const ProjectContext = z.strictObject({
  /** Owned by GENESIS (R2): null until GENESIS names the project. */
  name: opt(str(80)),
  /** Owned by GENESIS (R2). */
  one_line: opt(str(200)),
  purpose: z.enum(["academic", "personal", "startup", "hackathon", "other"]),
  deadline: opt(date()),
  team_size: z.number().int().min(1).max(50),
  skill_level: z.enum(["beginner", "intermediate", "advanced"]),
  hours_per_week: opt(range()),
  monthly_budget: opt(range()),
  /**
   * Owned by GENESIS (R2). The spec requires at least one type; the user creates the
   * context before GENESIS classifies it, so the schema allows an empty list and the
   * "at least one" rule is checked when Intake exits (Workflow Spec 3).
   */
  project_types: z.array(z.enum(PROJECT_TYPES)).max(PROJECT_TYPES.length),
  /** Owned by GENESIS (R2). */
  enabled_packs: z.array(z.enum(["software", "ml_data"])).max(2),
});

export const TeamMember = z.strictObject({
  name_or_role: str(80),
  skills: z.array(str(60)).max(30),
  hours_per_week: opt(z.number().min(0).max(80)),
});

export const Problem = z.strictObject({
  statement: txt(1500),
  affected_users: str(300),
  current_workarounds: opt(txt(1000)),
  impact: txt(800),
});

export const Objective = z.strictObject({
  statement: str(300),
  priority: priority3,
});

export const Outcome = z.strictObject({
  description: str(300),
  indicator: str(200),
  target: opt(str(120)),
  timeframe: opt(str(80)),
});

export const UserPersona = z.strictObject({
  name: str(60),
  description: txt(800),
  goals: z.array(str(200)).max(12),
  pain_points: z.array(str(200)).max(12),
  technical_proficiency: level3,
  is_primary: z.boolean(),
});

// --- 5.2 Requirements ---

export const FunctionalRequirement = z.strictObject({
  statement: str(400),
  rationale: opt(str(400)),
  priority: priority4,
  acceptance_criteria: z.array(str(300)).max(10),
});

export const NFR_CATEGORIES = [
  "performance",
  "scalability",
  "availability",
  "security",
  "privacy",
  "usability",
  "accessibility",
  "maintainability",
  "portability",
  "cost",
  "compliance",
] as const;

export const NonFunctionalRequirement = z.strictObject({
  category: z.enum(NFR_CATEGORIES),
  statement: str(400),
  metric: opt(str(200)),
  /** Owned by QUANTUM (R2). */
  target: opt(str(120)),
  priority: priority4,
});

export const Constraint = z.strictObject({
  category: z.enum(["time", "budget", "team", "skill", "technology", "platform", "legal", "data", "other"]),
  statement: str(400),
  hard: z.boolean(),
});

// --- 5.12 GENESIS reconstruction ---

export const SystemInput = z.strictObject({
  name: str(100),
  kind: z.enum(["user_action", "file", "data_feed", "sensor_or_device", "external_api", "schedule", "other"]),
  description: str(300),
  example: opt(str(200)),
});

export const ProcessingStep = z.strictObject({
  name: str(100),
  description: str(400),
  /** SystemInput or SystemOutput (an output can feed a later step). */
  consumes: z.array(ref()).min(1).max(20),
  /** SystemOutput. */
  produces: z.array(ref()).min(1).max(20),
  uses_ml: z.boolean(),
});

export const SystemOutput = z.strictObject({
  name: str(100),
  kind: z.enum(["ui_view", "file", "notification", "data_record", "api_response", "report", "other"]),
  description: str(300),
  /** UserPersona. */
  delivered_to: z.array(ref()).max(20),
});

export const Feature = z.strictObject({
  name: str(100),
  description: str(400),
  priority: priority4,
});

export const ConceptualBlock = z.strictObject({
  name: str(80),
  role: str(300),
  /** ConceptualBlock. A rough sketch, not a Component. */
  connects_to: z.array(ref()).max(20),
});

// --- 5.5 Assumption (created by any engine, R4) ---

export const Assumption = z.strictObject({
  statement: str(400),
  origin: z.enum(["inferred_by_genesis", "user_let_vision_assume", "inferred_by_engine"]),
  /** Owned by VERITAS (E9). Initial value "unverified". */
  status: z.enum(["unverified", "validated", "invalidated"]),
  /** Owned by VERITAS (E9). */
  validation_note: opt(str(600)),
  impact_if_wrong: level3,
});

// --- 5.11 Meta ---

export const OpenQuestion = z.strictObject({
  question: str(400),
  raised_by: str(80),
  severity: z.enum(["informational", "affects_section", "affects_verdict"]),
  /** Any entity type. */
  about: z.array(ref()).max(20),
  target_checkpoint: opt(z.number().int().min(1).max(4)),
  /** Owned by CORE and the user. Initial value "open". */
  state: z.enum(["open", "answered", "deferred"]),
  /** Owned by CORE and the user. */
  resolution: opt(txt(1000)),
  /** E12: an engine-addressed question goes back to its owner once, then to the checkpoint. */
  route: z.enum(["owner_engine", "checkpoint"]),
});

export const SectionNarrative = z.strictObject({
  section: z.number().int().min(1).max(28),
  text: txt(6000),
  /** Any entity type (gate G15). */
  mentions: z.array(ref()).max(100),
  not_applicable: z.boolean(),
  na_justification: opt(str(400)),
  depth: z.enum(["basic", "standard", "deep"]),
  gaps_note: opt(str(600)),
});
