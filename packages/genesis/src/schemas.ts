import { z } from "zod";
import { Basis } from "@vision/engine-kit";
import { Payloads } from "@vision/model";

/**
 * What GENESIS asks the model for, call by call (Engine Contracts 3). Each answer is turned into
 * proposal operations by code. Reconstruction is split into three calls so that each call fits
 * a free-plan per-minute token limit (D29).
 */

const id = z.string().min(1).max(12);
const ids = (n: number) => z.array(z.string().min(1).max(12)).max(n);
const s = (n: number) => z.string().min(1).max(n);

// --- call 1: classify ---
export const ClassifyOut = z.strictObject({
  is_english: z.boolean(),
  project_types: z.array(z.enum(Payloads.PROJECT_TYPES)).min(1).max(4),
  ml_needed: z.boolean(),
  ml_rationale: s(300),
  name: s(80),
  one_line: s(200),
  /** Other separate projects found in the idea text (Engine Contracts 3: several ideas in one). */
  other_ideas: z.array(s(200)).max(3),
  /** Parts outside software and ML, such as hardware (D8). */
  out_of_domain_parts: z.array(s(200)).max(4),
});

// --- call 2a: intent ---
export const IntentOut = z.strictObject({
  problem: z.strictObject({
    statement: s(1500),
    affected_users: s(300),
    current_workarounds: s(1000).nullable(),
    impact: s(800),
    basis: Basis,
  }),
  objectives: z.array(z.strictObject({ id, statement: s(300), priority: z.enum(["must", "should", "could"]), basis: Basis })).min(1).max(6),
  outcomes: z.array(z.strictObject({
    objective_id: id, description: s(300), indicator: s(200), target: s(120).nullable(), timeframe: s(80).nullable(), basis: Basis,
  })).max(6),
  personas: z.array(z.strictObject({
    id, name: s(60), description: s(800), goals: z.array(s(200)).max(5), pain_points: z.array(s(200)).max(5),
    technical_proficiency: z.enum(["low", "medium", "high"]), is_primary: z.boolean(), basis: Basis,
  })).min(1).max(4),
  constraints: z.array(z.strictObject({
    category: z.enum(["time", "budget", "team", "skill", "technology", "platform", "legal", "data", "other"]),
    statement: s(400), hard: z.boolean(), basis: Basis,
  })).max(8),
  assumptions: z.array(z.strictObject({ id, statement: s(400), impact_if_wrong: z.enum(["low", "medium", "high"]) })).max(8),
});

// --- call 2b: requirements ---
export const RequirementsOut = z.strictObject({
  features: z.array(z.strictObject({
    id, name: s(100), description: s(400), priority: z.enum(["must", "should", "could", "wont"]),
    requirements: z.array(z.strictObject({
      statement: s(400), rationale: s(400).nullable(), priority: z.enum(["must", "should", "could", "wont"]),
      acceptance_criteria: z.array(s(300)).min(1).max(4),
      objective_ids: ids(4), persona_ids: ids(4), basis: Basis,
    })).min(1).max(6),
  })).min(1).max(8),
  nfrs: z.array(z.strictObject({
    category: z.enum(Payloads.NFR_CATEGORIES), statement: s(400), metric: s(200).nullable(),
    priority: z.enum(["must", "should", "could", "wont"]), objective_ids: ids(4), basis: Basis,
  })).max(8),
});

// --- call 2c: system sketch (outside-in) ---
export const SketchOut = z.strictObject({
  inputs: z.array(z.strictObject({
    id, name: s(100), kind: z.enum(["user_action", "file", "data_feed", "sensor_or_device", "external_api", "schedule", "other"]),
    description: s(300), example: s(200).nullable(),
  })).min(1).max(8),
  outputs: z.array(z.strictObject({
    id, name: s(100), kind: z.enum(["ui_view", "file", "notification", "data_record", "api_response", "report", "other"]),
    description: s(300), persona_ids: ids(4),
  })).min(1).max(8),
  steps: z.array(z.strictObject({
    id, name: s(100), description: s(400), consumes: ids(6).min(1), produces: ids(6).min(1), uses_ml: z.boolean(),
  })).min(1).max(8),
  blocks: z.array(z.strictObject({ id, name: s(80), role: s(300), connects_to: ids(6), performs: ids(6) })).min(1).max(8),
});

// --- call 3: candidate questions (the ranking is deterministic, in code) ---
export const QuestionsOut = z.strictObject({
  candidates: z.array(z.strictObject({
    question: s(300),
    about: ids(5).min(1),
    impact_if_wrong: z.enum(["low", "medium", "high"]),
    why_it_matters: s(200),
    if_assumed: s(250),
  })).min(1).max(12),
});

// --- call 4: apply the user's answers ---
export const ApplyOut = (updatable: readonly { key: string; type: string; schema: z.ZodType }[]) =>
  z.strictObject({
    updates: updatable.length
      ? z.array(z.union(updatable.map((u) => z.strictObject({ key: z.literal(u.key), payload: u.schema, reason: s(300) })) as unknown as [z.ZodType, z.ZodType, ...z.ZodType[]])).max(12)
      : z.array(z.never()).max(0),
    new_assumptions: z.array(z.strictObject({ statement: s(400), impact_if_wrong: z.enum(["low", "medium", "high"]), from_question: id })).max(8),
    new_constraints: z.array(z.strictObject({
      category: z.enum(["time", "budget", "team", "skill", "technology", "platform", "legal", "data", "other"]),
      statement: s(400), hard: z.boolean(), from_question: id,
    })).max(6),
  });

// --- call 5: narratives §1–§6 ---
export const NarrativesOut = z.strictObject({
  sections: z.array(z.strictObject({ section: z.number().int().min(1).max(6), text: s(2400), mentions: ids(30) })).min(1).max(3),
});

export const OverviewOut = z.strictObject({ text: s(2400), mentions: ids(40) });
