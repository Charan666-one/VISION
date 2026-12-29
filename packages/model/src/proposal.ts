import { z } from "zod";
import { Confidence, Provenance } from "./envelope";
import { LINK_TYPE_NAMES } from "./links";
import { KEY_PATTERN, TEMP_REF_PATTERN, opt, ref, str } from "./primitives";
import { ENTITY_TYPES, REGISTRY, type EntityTypeName } from "./registry";
import * as M1 from "./payloads/milestone1";

/**
 * A proposal is the only way an engine changes the model (D2, Project Model Spec Section 8).
 * This file holds the generic operation shapes used for validation. `proposalJsonSchemaFor`
 * builds the strict schema an engine task is constrained to (one per task, ADR-009).
 */

const tempRef = z.string().regex(TEMP_REF_PATTERN);
const entityKey = z.string().regex(KEY_PATTERN);

export const CreateOp = z.strictObject({
  op: z.literal("create"),
  temp_ref: tempRef,
  type: z.enum(ENTITY_TYPES),
  payload: z.record(z.string(), z.unknown()), // checked against the type's schema in pipeline step 1
  provenance: Provenance,
  confidence: Confidence,
});

export const UpdateOp = z.strictObject({
  op: z.literal("update"),
  id: entityKey,
  base_version: z.number().int().min(1),
  payload: z.record(z.string(), z.unknown()), // full replacement; CORE computes the field diff
  provenance: Provenance,
  confidence: Confidence,
});

export const SuggestOp = z.strictObject({
  op: z.literal("suggest"),
  id: entityKey,
  base_version: z.number().int().min(1),
  payload: z.record(z.string(), z.unknown()),
  reason: str(400),
});

export const RetireOp = z.strictObject({
  op: z.literal("retire"),
  id: entityKey,
  to: z.enum(["rejected", "superseded"]),
  replacement: opt(ref()),
  reason: str(300),
});

export const LinkOp = z.strictObject({
  op: z.enum(["link", "unlink"]),
  link_type: z.enum(LINK_TYPE_NAMES),
  from: ref(),
  to: ref(),
});

export const Operation = z.union([CreateOp, UpdateOp, SuggestOp, RetireOp, LinkOp]);
export type Operation = z.infer<typeof Operation>;

/** OpenQuestions sent alongside operations. CORE turns each into an OpenQuestion create, raised by the engine. */
export const ProposedQuestion = z.strictObject({
  question: str(400),
  severity: M1.OpenQuestion.shape.severity,
  about: z.array(ref()).max(20),
  target_checkpoint: opt(z.number().int().min(1).max(4)),
  route: M1.OpenQuestion.shape.route,
});

export const Proposal = z.strictObject({
  engine: str(40),
  task_id: str(120),
  input_version: z.number().int().min(0),
  operations: z.array(Operation).max(60), // Spec 13: at most 60 operations per proposal
  open_questions: z.array(ProposedQuestion).max(20),
  notes: opt(str(1000)),
});
export type Proposal = z.infer<typeof Proposal>;

/**
 * The strict JSON Schema an engine task is constrained to: create operations only for the
 * given types (each with its own payload schema), plus updates, links and questions.
 * Every object is closed and every field required (ADR-009).
 */
export function proposalJsonSchemaFor(types: readonly EntityTypeName[]): Record<string, unknown> {
  const creates = types.map((t) => {
    const payload = REGISTRY[t].payload;
    if (!payload) throw new Error(`${t} has no payload schema yet`);
    return z.strictObject({
      op: z.literal("create"),
      temp_ref: tempRef,
      type: z.literal(t),
      payload,
      provenance: Provenance,
      confidence: Confidence,
    });
  });
  const updates = types.map((t) =>
    z.strictObject({
      op: z.literal("update"),
      id: entityKey,
      base_version: z.number().int().min(1),
      type: z.literal(t),
      payload: REGISTRY[t].payload!,
      provenance: Provenance,
      confidence: Confidence,
    }),
  );
  const ops = [...creates, ...updates, LinkOp, RetireOp] as unknown as [z.ZodType, z.ZodType, ...z.ZodType[]];
  const schema = z.strictObject({
    operations: z.array(z.union(ops)).max(60),
    open_questions: z.array(ProposedQuestion).max(20),
    notes: opt(str(1000)),
  });
  return z.toJSONSchema(schema, { unrepresentable: "any" }) as Record<string, unknown>;
}
