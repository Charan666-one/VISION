import { z } from "zod";
import { opt, range, ref, str, txt } from "../primitives";

/**
 * Payload schemas for EVOLVE's proposals and CORE's impact reports (Project Model Spec 5.9,
 * Engine Contracts 10), with correction E15 (D34, approved by D35):
 *
 * - Draft branches are not in the store yet, so a variant's design changes are kept as a
 *   structured `changes` list on the variant. Nothing is written to the main design; adopting a
 *   variant (Merge, not built) turns the list into one changeset on main.
 * - `decision_state` belongs to the user (adopt, reject, defer at Checkpoint 4); EVOLVE creates
 *   every proposal as `proposed`.
 * - An enhancement names the parts it touches and carries EVOLVE's own effort estimate, so CORE
 *   can compute its impact deterministically.
 * - An impact report keeps the score changes it computed and a note on how it was computed.
 */

const decisionState = z.enum(["proposed", "adopted", "rejected", "deferred"]);

/** One change a variant makes to the design. A variant has at least one `choose` (Engine Contracts 10). */
export const VariantChange = z.discriminatedUnion("kind", [
  /** Choose a different option for an existing decision (one of the decision's own options). */
  z.strictObject({ kind: z.literal("choose"), decision: ref(), option: ref(), note: str(300) }),
  /** Leave a component out of this variant. */
  z.strictObject({ kind: z.literal("remove"), component: ref(), note: str(300) }),
  /** Change what a component does, in words. */
  z.strictObject({ kind: z.literal("change"), component: ref(), note: str(300) }),
  /** A component the variant adds, with EVOLVE's estimate of the effort to build it. */
  z.strictObject({ kind: z.literal("add"), name: str(80), note: str(300), effort_hours: range() }),
]);

export const ArchitectureVariant = z.strictObject({
  name: str(100),
  description: txt(1500),
  /** The name the variant's changes go under; no branch is stored until Merge exists (E15). */
  draft_branch: str(60),
  tradeoffs: z.array(str(300)).max(8),
  /** Owned by the user (E15). */
  decision_state: decisionState,
  changes: z.array(VariantChange).min(1).max(12),
});

export const Enhancement = z.strictObject({
  title: str(120),
  description: txt(1000),
  category: z.enum(["feature", "scalability", "ux", "reliability", "security", "learning"]),
  scope: z.enum(["must_for_deadline", "stretch", "future_work"]),
  /** Owned by the user (E15). */
  decision_state: decisionState,
  draft_branch: opt(str(60)),
  /** Existing parts the enhancement changes (E15). */
  touches: z.array(ref()).max(8),
  /** EVOLVE's estimate of the effort, labelled as such wherever it is shown (E15). */
  effort_hours: range(),
});

export const ImpactReport = z.strictObject({
  subject: ref(),
  affected: z.array(ref()).max(40),
  effort_delta: opt(range()),
  cost_delta: opt(range()),
  risk_changes: z.array(z.strictObject({ risk: opt(ref()), change: str(300) })).max(12),
  /** Weighted totals of the options a variant chooses, against the current choice (E15). */
  score_changes: z.array(z.strictObject({ decision: ref(), from: opt(ref()), to: ref(), from_total: opt(z.number()), to_total: opt(z.number()) })).max(12),
  /** How CORE computed the deltas, and what it could not compute (E15). */
  basis_note: str(600),
  /** Owned by EVOLVE: the plain-language summary, written after the numbers. */
  summary: opt(txt(1000)),
});
