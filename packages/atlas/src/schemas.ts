import { z } from "zod";

/**
 * What ATLAS asks the model for (Engine Contracts 7). The model uses local ids ("C1", "E2") for
 * new items and existing keys ("FR-003") for what is already in the model; code maps them, keeps
 * only known keys and trims lists. Key lists are generous on purpose (D32).
 */

const s = (n: number) => z.string().min(1).max(n);
const ids = (n: number) => z.array(z.string().min(1).max(40)).max(n);
const level = z.enum(["low", "medium", "high"]);

export const DecomposeOut = z.strictObject({
  components: z
    .array(z.strictObject({
      id: s(8),
      name: s(80),
      kind: z.enum(["frontend", "backend_service", "worker", "ml_model", "integration", "library_module", "external_component"]),
      purpose: s(400),
      is_external: z.boolean(),
      responsibilities: z.array(s(300)).max(6),
      implements: ids(40),
      refines_blocks: ids(20),
      confidence: level,
    }))
    .min(1)
    .max(10),
  /** Why this shape suits the team (or why a larger one is justified). */
  sizing_note: s(500),
});

/** A follow-up when must/should requirements were left uncovered. */
export const AssignOut = z.strictObject({
  assignments: z.array(z.strictObject({ requirement: s(16), component: s(16) })).max(40),
});

export const InterfacesOut = z.strictObject({
  interfaces: z
    .array(z.strictObject({
      name: s(100),
      style: z.enum(["rest", "graphql", "rpc", "event", "queue", "file", "library_call", "ui", "hardware_link", "other"]),
      provider: s(16),
      consumers: ids(20),
      operations: z
        .array(z.strictObject({ name: s(80), purpose: s(300), inputs: s(400), outputs: s(400), errors: s(300).nullable() }))
        .min(1)
        .max(5),
    }))
    .max(8),
});

export const DataOut = z.strictObject({
  entities: z
    .array(z.strictObject({
      id: s(8),
      name: s(80),
      description: s(400),
      attributes: z.array(z.strictObject({ name: s(60), type: s(40), required: z.boolean(), description: s(200).nullable() })).min(1).max(14),
      identifier: z.array(s(60)).min(1).max(3),
      associations: z.array(z.strictObject({ target: s(16), cardinality: z.enum(["one_to_one", "one_to_many", "many_to_many"]), description: s(200).nullable() })).max(8),
    }))
    .max(10),
  stores: z
    .array(z.strictObject({
      name: s(80),
      kind: z.enum(["relational", "document", "key_value", "vector", "object", "search", "cache", "file", "other"]),
      holds: ids(20),
      used_by: ids(20),
      rationale: s(400),
    }))
    .max(4),
});

export const TechOut = z.strictObject({
  decisions: z
    .array(z.strictObject({
      question: s(300),
      applies_to: ids(20),
      options: z
        .array(z.strictObject({
          name: s(80),
          category: z.enum(["language", "framework", "library", "database", "model", "hosting", "service", "tool", "other"]),
          description: s(400),
          maturity: z.enum(["emerging", "established", "mature"]),
          learning_cost: z.enum(["low", "medium", "high"]),
          license: s(80).nullable(),
        }))
        .min(1)
        .max(4),
      /** Required when a decision has a single option. */
      single_option_reason: s(300).nullable(),
      criteria: z.array(z.strictObject({ name: s(80), description: s(300) })).min(1).max(5),
      rationale: s(1400),
      constrained_by: ids(10),
      evidence: ids(10),
    }))
    .min(1)
    .max(6),
});

export const InfraOut = z.strictObject({
  elements: z
    .array(z.strictObject({
      name: s(80),
      kind: z.enum(["compute", "hosting", "network", "storage", "queue", "cdn", "monitoring", "ci_cd", "gpu", "third_party_service"]),
      description: s(400),
      sizing: s(300).nullable(),
      hosts: ids(20),
    }))
    .max(8),
});

export const NarrativesOut = z.strictObject({
  sections: z.array(z.strictObject({ section: z.number().int().min(13).max(21), text: s(2600), mentions: ids(60) })).max(4),
});
