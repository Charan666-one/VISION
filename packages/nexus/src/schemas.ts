import { z } from "zod";
import { loose } from "@vision/engine-kit";

/** What NEXUS asks the model for (Engine Contracts 8). Code keeps only known keys (D32). */

const s = (n: number) => z.string().min(1).max(n);
const ids = (n: number) => z.array(z.string().min(1).max(40)).max(n);

export const RelationsOut = z.strictObject({
  dependencies: z
    .array(z.strictObject({
      from: s(16),
      to: s(16),
      kind: loose(["runtime", "build", "data", "deployment", "knowledge"], "runtime"),
      strength: loose(["hard", "soft"], "hard"),
      rationale: s(300),
    }))
    .max(40),
  flows: z
    .array(z.strictObject({
      from: s(16),
      to: s(16),
      carries: ids(20),
      description: s(300),
      trigger: s(200).nullable(),
      frequency: s(80).nullable(),
      sensitive: z.boolean(),
    }))
    .max(30),
});

export const NarrativesOut = z.strictObject({
  sections: z.array(z.strictObject({ section: z.number().int().min(16).max(17), text: s(2600), mentions: ids(60) })).max(2),
});

export const RoadmapOut = z.strictObject({
  milestones: z.array(z.strictObject({ name: s(100), goal: s(400), demonstrable: z.boolean() })).min(1).max(8),
  work_packages: z
    .array(z.strictObject({ name: s(100), description: s(500), milestone: z.number().int().min(1).max(8), covers: ids(6), after: z.array(s(100)).max(8) }))
    .max(20),
});

export const RoadmapNarrativeOut = z.strictObject({ text: s(2600), mentions: ids(60) });
