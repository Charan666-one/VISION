import { z } from "zod";

const s = (n: number) => z.string().min(1).max(n);
const score = z.number().int().min(1).max(5);

export const ValidateOut = z.strictObject({
  effort: z.strictObject({ low: z.number().min(1).max(100000), likely: z.number().min(1).max(100000), high: z.number().min(1).max(100000) }),
  assumptions: z.array(s(380)).min(1).max(5),
  basis: s(300),
  confidence: z.enum(["low", "medium", "high"]),
  risks: z.array(z.strictObject({ key: s(16), likelihood: score, impact: score, justification: s(300) })).max(15),
});

const range = z.strictObject({ low: z.number().min(0).max(1_000_000), likely: z.number().min(0).max(1_000_000), high: z.number().min(0).max(1_000_000) });
const ids = (n: number) => z.array(z.string().min(1).max(40)).max(n);

/** MapAndQuantify, call 1: three-point inputs per component (build hours) and per infrastructure element (monthly cost). */
export const EstimatesOut = z.strictObject({
  assumptions: z.array(z.strictObject({ id: s(8), statement: s(380) })).min(1).max(8),
  components: z.array(z.strictObject({ key: s(16), hours: range, assumption_ids: ids(8), basis: s(240) })).max(12),
  infrastructure: z.array(z.strictObject({ key: s(16), monthly_cost: range, price_basis: z.enum(["evidence", "assumption"]), assumption_ids: ids(8), basis: s(240) })).max(10),
  currency: z.enum(["USD", "EUR", "GBP", "INR"]),
  confidence: z.enum(["low", "medium", "high"]),
});

/** MapAndQuantify, call 2: criterion importance (code turns it into weights) and 0–10 scores. */
export const ScoresOut = z.strictObject({
  decisions: z
    .array(z.strictObject({
      key: s(16),
      importance: z.array(z.strictObject({ criterion: s(16), importance: z.number().int().min(1).max(5) })).max(6),
      scores: z.array(z.strictObject({ option: s(16), criterion: s(16), value: z.number().min(0).max(10), justification: s(200) })).max(30),
    }))
    .max(4),
});

export const NarrativeOut = z.strictObject({ text: s(2600), mentions: ids(60) });
