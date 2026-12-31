import { z } from "zod";
import { Basis } from "@vision/engine-kit";

/** What COGNITO asks the model for (Engine Contracts 4). Code turns each answer into proposal operations. */

const s = (n: number) => z.string().min(1).max(n);
const keys = (n: number) => z.array(z.string().min(1).max(16)).max(n);

export const MAX_CONCEPTS = 12;

export const ConceptsOut = z.strictObject({
  concepts: z
    .array(z.strictObject({
      name: s(100),
      explanation: s(2000),
      why_it_matters: s(400),
      difficulty: z.enum(["basic", "intermediate", "advanced"]),
      required_by: keys(10),
      basis: Basis,
    }))
    .max(MAX_CONCEPTS),
  glossary: z.array(z.strictObject({ term: s(80), definition: s(500) })).max(20),
});

export const PrerequisitesOut = z.strictObject({
  prerequisites: z
    .array(z.strictObject({
      skill: s(120),
      required_level: z.enum(["basic", "working", "advanced"]),
      team_has_it: z.enum(["yes", "partly", "no", "unknown"]),
      supporting_skill: s(60).nullable(),
      learning_effort: z.strictObject({ low: z.number().min(0), likely: z.number().min(0), high: z.number().min(0) }),
      required_by: keys(10),
      basis: Basis,
    }))
    .max(10),
  section_7: z.strictObject({ text: s(2400), mentions: keys(30) }),
  section_8: z.strictObject({ text: s(2000), mentions: keys(30) }),
});

export const RefreshOut = z.strictObject({
  prerequisites: z
    .array(z.strictObject({
      skill: s(120),
      required_level: z.enum(["basic", "working", "advanced"]),
      team_has_it: z.enum(["yes", "partly", "no", "unknown"]),
      supporting_skill: s(60).nullable(),
      learning_effort: z.strictObject({ low: z.number().min(0), likely: z.number().min(0), high: z.number().min(0) }),
      for_technology: s(16),
    }))
    .max(6),
  section_8: z.strictObject({ text: s(2000), mentions: keys(30) }).nullable(),
});
