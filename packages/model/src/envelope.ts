import { z } from "zod";
import { opt, ref, str } from "./primitives";

/** Project Model Spec Section 2: provenance (D3). */
export const ProvenanceKind = z.enum(["evidence", "user_stated", "assumption", "inference", "estimate", "derived"]);
export type ProvenanceKind = z.infer<typeof ProvenanceKind>;

export const Provenance = z.strictObject({
  kind: ProvenanceKind,
  /** At least 1 when kind = evidence (checked in pipeline step 3). */
  excerpt_refs: z.array(ref()).max(20),
  assumption_refs: z.array(ref()).max(20),
  basis_note: opt(str(500)),
});
export type Provenance = z.infer<typeof Provenance>;

export const Confidence = z.strictObject({
  level: z.enum(["low", "medium", "high"]),
  justification: str(300),
});
export type Confidence = z.infer<typeof Confidence>;

export const EntityStatus = z.enum(["proposed", "confirmed", "stale", "rejected", "superseded"]);
export type EntityStatus = z.infer<typeof EntityStatus>;

/** Statuses that count as "active" (shown in the blueprint). */
export const ACTIVE_STATUSES: readonly EntityStatus[] = ["proposed", "confirmed", "stale"];

export const ProducedBy = z.strictObject({
  actor_type: z.enum(["engine", "user", "system"]),
  actor: str(80),
  prompt_version: opt(str(40)),
  model_id: opt(str(120)),
});
export type ProducedBy = z.infer<typeof ProducedBy>;
