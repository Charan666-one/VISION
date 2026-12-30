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
