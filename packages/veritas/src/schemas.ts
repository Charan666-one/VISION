import { z } from "zod";
import { loose } from "@vision/engine-kit";

/**
 * What VERITAS asks the model for (Engine Contracts 6). Code decides what is kept. Key lists are
 * generous on purpose (D32): code keeps only known keys and trims each list to the payload's cap,
 * so a model that cites one key too many costs nothing instead of a repair call.
 */

const s = (n: number) => z.string().min(1).max(n);
const keys = (n: number) => z.array(z.string().min(1).max(40)).max(n);
const level = z.enum(["low", "medium", "high"]);

export const CheckOut = z.strictObject({
  claims: z.array(z.strictObject({ id: s(8), supported: z.enum(["yes", "partly", "no"]), note: s(300) })).max(12),
});

export const Pass1AOut = z.strictObject({
  assumptions: z.array(z.strictObject({ key: s(16), status: z.enum(["validated", "invalidated", "unverified"]), note: s(500) })).max(30),
  findings: z
    .array(z.strictObject({
      dimension: z.enum(["technical", "data", "skill", "cost", "legal_ethical"]),
      finding: s(900),
      effect: z.enum(["supports", "concern", "blocker"]),
      excerpt_ids: keys(20),
      confidence: level,
    }))
    .max(15),
});

export const Pass1BOut = z.strictObject({
  differentiation: z
    .array(z.strictObject({ statement: s(380), compared_to: keys(20), strength: z.enum(["weak", "moderate", "strong"]), excerpt_ids: keys(20) }))
    .max(6),
  risks: z
    .array(z.strictObject({
      statement: s(380),
      /** Free text: an unknown category becomes "other" in code. */
      category: s(40),
      mitigation: s(550),
      contingency: s(550).nullable(),
      affects: keys(30),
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
    rests_on: keys(40),
    confidence: level,
  });

export const NarrativesOut = z.strictObject({
  sections: z.array(z.strictObject({ section: z.number().int().min(10).max(12), text: s(2400), mentions: keys(60) })).max(3),
});

const test = z.strictObject({
  level: loose(["unit", "integration", "system", "acceptance", "performance", "security", "usability"], "system"),
  description: s(480),
  method: s(290),
  exit_criterion: s(290),
  verifies: keys(20),
});

export const TestsOut = z.strictObject({
  tests: z.array(test).max(24),
  mitigations: z.array(z.strictObject({ risk: s(16), mitigation: s(550), contingency: s(550).nullable() })).max(12),
});

export const CoverOut = z.strictObject({ tests: z.array(test).max(16) });

export const FinalNarrativesOut = z.strictObject({
  sections: z.array(z.strictObject({ section: z.number().int().min(23).max(27), text: s(2600), mentions: keys(60) })).min(2).max(2),
});
