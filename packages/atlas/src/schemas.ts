import { z } from "zod";
import { loose } from "@vision/engine-kit";

const TECH_CATEGORIES = ["language", "framework", "library", "database", "model", "hosting", "service", "tool", "other"] as const;
/** The model may name a category freely; code maps it onto the model's list (D32, D33). */
export function techCategory(raw: string): (typeof TECH_CATEGORIES)[number] {
  const c = raw.toLowerCase().trim();
  const exact = TECH_CATEGORIES.find((t) => t === c);
  if (exact) return exact;
  if (/database|storage|store|cache|\bdb\b|sql/.test(c)) return "database";
  if (/host|cloud|deploy|platform|infra|server|container/.test(c)) return "hosting";
  if (/framework/.test(c)) return "framework";
  if (/librar|package|sdk/.test(c)) return "library";
  if (/language/.test(c)) return "language";
  if (/model|\bml\b|ai\b|llm/.test(c)) return "model";
  if (/service|api|saas|provider|auth|email|notification/.test(c)) return "service";
  if (/tool|build|test|ci\b/.test(c)) return "tool";
  return "other";
}

/**
 * What ATLAS asks the model for (Engine Contracts 7). The model uses local ids ("C1", "E2") for
 * new items and existing keys ("FR-003") for what is already in the model; code maps them, keeps
 * only known keys and trims lists. Key lists are generous on purpose (D32).
 */

const s = (n: number) => z.string().min(1).max(n);
const ids = (n: number) => z.array(z.string().min(1).max(40)).max(n);
const level = loose(["low", "medium", "high"], "medium");

export const DecomposeOut = z.strictObject({
  components: z
    .array(z.strictObject({
      id: s(8),
      name: s(80),
      kind: loose(["frontend", "backend_service", "worker", "ml_model", "integration", "library_module", "external_component"], "backend_service"),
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
      style: loose(["rest", "graphql", "rpc", "event", "queue", "file", "library_call", "ui", "hardware_link", "other"], "other"),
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
      associations: z.array(z.strictObject({ target: s(16), cardinality: loose(["one_to_one", "one_to_many", "many_to_many"], "one_to_many"), description: s(200).nullable() })).max(8),
    }))
    .max(10),
  stores: z
    .array(z.strictObject({
      name: s(80),
      kind: loose(["relational", "document", "key_value", "vector", "object", "search", "cache", "file", "other"], "other"),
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
          category: z.string().min(1).max(40).describe("One of: language, framework, library, database, model, hosting, service, tool, other.").transform(techCategory),
          description: s(400),
          maturity: loose(["emerging", "established", "mature"], "established"),
          learning_cost: loose(["low", "medium", "high"], "medium"),
          license: s(80).nullable(),
        }))
        .min(1)
        .max(4),
      /** Required when a decision has a single option. */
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
      kind: loose(["compute", "hosting", "network", "storage", "queue", "cdn", "monitoring", "ci_cd", "gpu", "third_party_service"], "compute"),
      description: s(400),
      sizing: s(300).nullable(),
      hosts: ids(20),
    }))
    .max(8),
});

export const NarrativesOut = z.strictObject({
  sections: z.array(z.strictObject({ section: z.number().int().min(13).max(21), text: s(2600), mentions: ids(60) })).max(4),
});
