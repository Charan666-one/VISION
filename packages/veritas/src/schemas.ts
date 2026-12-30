import { z } from "zod";

/** What VERITAS asks the model for (Engine Contracts 6). Code decides what is kept. */

const s = (n: number) => z.string().min(1).max(n);
const keys = (n: number) => z.array(z.string().min(1).max(16)).max(n);
const level = z.enum(["low", "medium", "high"]);

export const CheckOut = z.strictObject({
  claims: z.array(z.strictObject({ id: s(8), supported: z.enum(["yes", "partly", "no"]), note: s(300) })).max(12),
});

export const Pass1Out = z.strictObject({
  assumptions: z.array(z.strictObject({ key: s(16), status: z.enum(["validated", "invalidated", "unverified"]), note: s(500) })).max(30),
  findings: z
    .array(z.strictObject({
      dimension: z.enum(["technical", "data", "skill", "cost", "legal_ethical"]),
      finding: s(900),
      effect: z.enum(["supports", "concern", "blocker"]),
      excerpt_ids: keys(5),
      confidence: level,
    }))
    .max(15),
  differentiation: z
    .array(z.strictObject({ statement: s(380), compared_to: keys(6), strength: z.enum(["weak", "moderate", "strong"]), excerpt_ids: keys(5) }))
    .max(6),
  risks: z
    .array(z.strictObject({
      statement: s(380),
      category: z.enum(["technical", "schedule", "cost", "skill", "data", "legal_ethical", "dependency", "security", "other"]),
      mitigation: s(550),
      contingency: s(550).nullable(),
      affects: keys(5),
      confidence: level,
    }))
    .max(8),
});

/** The verdict enum depends on the findings: with a blocker, "proceed" is not offered (deterministic rule). */
export const verdictOut = (options: readonly [string, ...string[]]) =>
  z.strictObject({
    time_finding: z.strictObject({ finding: s(900), effect: z.enum(["supports", "concern", "blocker"]) }),
    verdict: z.enum(options),
    reasoning: s(1900),
    required_changes: z.array(s(280)).max(8),
    rests_on: keys(15),
    confidence: level,
  });

export const NarrativesOut = z.strictObject({
  sections: z.array(z.strictObject({ section: z.number().int().min(10).max(12), text: s(2400), mentions: keys(40) })).max(3),
});
