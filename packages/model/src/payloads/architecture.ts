import { z } from "zod";
import { opt, ref, str, txt } from "../primitives";

/**
 * Payload schemas for the architecture (Project Model Spec 5.6, ATLAS), the decision analysis
 * (5.8, QUANTUM's Score and Criterion weights) and the relations NEXUS writes (5.7).
 *
 * Everything here is design-level description (D6): interface operations, data attributes and
 * infrastructure are prose fields, never executable code, schemas or configuration.
 */

export const Component = z.strictObject({
  name: str(80),
  kind: z.enum(["frontend", "backend_service", "worker", "ml_model", "integration", "library_module", "external_component"]),
  purpose: str(400),
  /** External parts (hardware, third-party systems, D8) are interface-only. */
  is_external: z.boolean(),
});

export const Responsibility = z.strictObject({
  component: ref(),
  statement: str(300),
});

export const InterfaceOperation = z.strictObject({
  name: str(80),
  purpose: str(300),
  inputs: str(400),
  outputs: str(400),
  errors: opt(str(300)),
});

export const Interface = z.strictObject({
  name: str(100),
  style: z.enum(["rest", "graphql", "rpc", "event", "queue", "file", "library_call", "ui", "hardware_link", "other"]),
  provider: ref(),
  consumers: z.array(ref()).max(20),
  operations: z.array(InterfaceOperation).min(1).max(20),
});

export const DataEntity = z.strictObject({
  name: str(80),
  description: str(400),
  attributes: z
    .array(z.strictObject({ name: str(60), type: str(40), required: z.boolean(), description: opt(str(200)) }))
    .min(1)
    .max(40),
  identifier: z.array(str(60)).min(1).max(5),
  associations: z
    .array(z.strictObject({ target: ref(), cardinality: z.enum(["one_to_one", "one_to_many", "many_to_many"]), description: opt(str(200)) }))
    .max(20),
});

export const DataStore = z.strictObject({
  name: str(80),
  kind: z.enum(["relational", "document", "key_value", "vector", "object", "search", "cache", "file", "other"]),
  holds: z.array(ref()).max(40),
  rationale: str(400),
});

export const InfrastructureElement = z.strictObject({
  name: str(80),
  kind: z.enum(["compute", "hosting", "network", "storage", "queue", "cdn", "monitoring", "ci_cd", "gpu", "third_party_service"]),
  description: str(400),
  sizing: opt(str(300)),
});

export const TechnologyOption = z.strictObject({
  name: str(80),
  category: z.enum(["language", "framework", "library", "database", "model", "hosting", "service", "tool", "other"]),
  description: str(400),
  maturity: z.enum(["emerging", "established", "mature"]),
  learning_cost: z.enum(["low", "medium", "high"]),
  license: opt(str(80)),
});

export const Decision = z.strictObject({
  question: str(300),
  options: z.array(ref()).min(1).max(8),
  /** Owned by QUANTUM: the option with the highest weighted total (E1). */
  recommended: opt(ref()),
  /** Owned by the user (Checkpoint 3). */
  chosen: opt(ref()),
  rationale: opt(txt(1500)),
  /** Derived by CORE from `recommended` and `chosen` (E1). */
  status: opt(z.enum(["open", "recommended", "decided"])),
  /** Owned by the user. */
  decided_by: opt(z.enum(["user_choice", "accepted_recommendation", "user_override"])),
});

/** E1: open → recommended → decided follows from which fields are set. */
export function decisionStatus(p: Record<string, unknown>): "open" | "recommended" | "decided" {
  if (p.chosen) return "decided";
  if (p.recommended) return "recommended";
  return "open";
}

export const Criterion = z.strictObject({
  decision: ref(),
  name: str(80),
  description: str(300),
  /** Owned by QUANTUM (E2): 0–1; the weights of one decision add up to 1 (G7). */
  weight: opt(z.number().min(0).max(1)),
});

export const Score = z.strictObject({
  decision: ref(),
  option: ref(),
  criterion: ref(),
  value: z.number().min(0).max(10),
  justification: str(400),
});

export const Dependency = z.strictObject({
  from: ref(),
  to: ref(),
  kind: z.enum(["runtime", "build", "data", "deployment", "knowledge"]),
  strength: z.enum(["hard", "soft"]),
  rationale: str(300),
});

export const DataFlow = z.strictObject({
  from: ref(),
  to: ref(),
  carries: z.array(ref()).max(20),
  description: str(300),
  trigger: opt(str(200)),
  frequency: opt(str(80)),
  sensitive: z.boolean(),
});
