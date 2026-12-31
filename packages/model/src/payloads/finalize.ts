import { z } from "zod";
import { date, opt, ref, str } from "../primitives";

/**
 * Payload schemas for the Finalize stage (Project Model Spec 5.5 and 5.9): VERITAS's test strategy
 * and NEXUS's roadmap. ExperimentPlan (ML pack) is not built yet.
 */

export const TestStrategyItem = z.strictObject({
  level: z.enum(["unit", "integration", "system", "acceptance", "performance", "security", "usability", "ml_evaluation"]),
  description: str(500),
  method: str(300),
  exit_criterion: str(300),
});

export const Milestone = z.strictObject({
  name: str(100),
  goal: str(400),
  sequence: z.number().int().min(1).max(20),
  target_date: opt(date()),
  /** The minimum demonstrable version comes early (D7). */
  demonstrable: z.boolean(),
});

export const WorkPackage = z.strictObject({
  name: str(100),
  description: str(500),
  milestone: ref(),
  covers: z.array(ref()).min(1).max(12),
  assignee: opt(ref()),
});
