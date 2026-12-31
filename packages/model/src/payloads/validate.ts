import { z } from "zod";
import { opt, range, ref, str, txt } from "../primitives";

/**
 * Payload schemas for the Validate stage (Project Model Spec 5.5, VERITAS; Estimate from 5.8,
 * QUANTUM). TestStrategyItem is in finalize.ts; ExperimentPlan is not built yet.
 */

export const FeasibilityFinding = z.strictObject({
  dimension: z.enum(["technical", "data", "skill", "time", "cost", "legal_ethical"]),
  finding: txt(1000),
  effect: z.enum(["supports", "concern", "blocker"]),
});

export const FeasibilityVerdict = z.strictObject({
  verdict: z.enum(["proceed", "proceed_with_changes", "reconsider"]),
  reasoning: txt(2000),
  required_changes: z.array(str(300)).max(10),
});

export const DifferentiationPoint = z.strictObject({
  statement: str(400),
  compared_to: z.array(ref()).min(1).max(10),
  strength: z.enum(["weak", "moderate", "strong"]),
});

const score5 = z.number().int().min(1).max(5);

export const Risk = z.strictObject({
  statement: str(400),
  category: z.enum(["technical", "schedule", "cost", "skill", "data", "legal_ethical", "dependency", "security", "other"]),
  /** Owned by QUANTUM (E6). */
  likelihood: opt(score5),
  /** Owned by QUANTUM (E6). */
  impact: opt(score5),
  /** Derived by CORE: likelihood × impact once both are set. */
  score: opt(z.number().int().min(1).max(25)),
  mitigation: opt(str(600)),
  contingency: opt(str(600)),
});

export const Estimate = z.strictObject({
  subject: ref(),
  quantity: z.enum(["effort_hours", "duration_weeks", "monthly_cost", "one_time_cost", "compute_hours", "latency", "throughput", "storage"]),
  range: range(),
  method: z.enum(["three_point", "analogy", "parametric", "monte_carlo", "vendor_pricing"]),
  notes: opt(str(600)),
});

/** G11 and Spec 5.5: score = likelihood × impact, or null until QUANTUM has scored the risk. */
export const riskScore = (p: Record<string, unknown>) =>
  typeof p.likelihood === "number" && typeof p.impact === "number" ? p.likelihood * p.impact : null;
