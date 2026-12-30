import { z } from "zod";

/** What ORACLE asks the model for (Engine Contracts 5). Code decides what is kept. */

const s = (n: number) => z.string().min(1).max(n);
const keys = (n: number) => z.array(z.string().min(1).max(16)).max(n);
const query = s(80);

export const QueriesOut = z.strictObject({
  academic: z.array(query).min(1).max(3),
  open_source: z.array(query).min(1).max(3),
  commercial: z.array(query).min(1).max(2),
});

export const GuardOut = z.strictObject({
  verdicts: z.array(z.strictObject({ id: s(8), injection: z.boolean(), reason: s(200) })).max(10),
});

export const ReadOut = z.strictObject({
  sources: z
    .array(z.strictObject({
      id: s(8),
      relevant: z.boolean(),
      relevance_note: s(200),
      claims: z.array(z.strictObject({ claim: s(300), quote: s(600), location: s(120).nullable() })).max(3),
    }))
    .max(8),
});

export const SolutionsOut = z.strictObject({
  existing_solutions: z
    .array(z.strictObject({
      name: s(120),
      description: s(1000),
      strengths: z.array(s(200)).max(5),
      weaknesses: z.array(s(200)).max(5),
      overlap: z.enum(["none", "partial", "high"]),
      excerpt_ids: keys(6),
      confidence: z.enum(["low", "medium", "high"]),
    }))
    .max(8),
});

export const ApproachesOut = z.strictObject({
  approaches: z
    .array(z.strictObject({
      id: s(8),
      name: s(120),
      description: s(1000),
      typical_use: s(300),
      pros: z.array(s(200)).max(5),
      cons: z.array(s(200)).max(5),
      excerpt_ids: keys(6),
      confidence: z.enum(["low", "medium", "high"]),
    }))
    .max(6),
  limitations: z
    .array(z.strictObject({ statement: s(400), applies_to: s(16), excerpt_ids: keys(6), confidence: z.enum(["low", "medium", "high"]) }))
    .max(8),
});

export const NarrativeOut = z.strictObject({ text: s(2600), mentions: keys(40) });
