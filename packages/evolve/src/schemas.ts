import { z } from "zod";
import { loose } from "@vision/engine-kit";

/** What EVOLVE asks the model for (Engine Contracts 10). Flat objects with nulls; code keeps only known keys (D32). */

const s = (n: number) => z.string().min(1).max(n);
const hours = z.number().min(0).max(5000).nullable();

export const VariantOut = z.strictObject({
  found: z.boolean(),
  no_variant_reason: s(300).nullable(),
  name: s(100).nullable(),
  description: s(1500).nullable(),
  tradeoffs: z.array(s(300)).max(8),
  changes: z
    .array(z.strictObject({
      kind: loose(["choose", "remove", "change", "add"], "change"),
      decision: s(16).nullable(),
      option: s(16).nullable(),
      component: s(16).nullable(),
      name: s(80).nullable(),
      note: s(300),
      effort_low: hours,
      effort_likely: hours,
      effort_high: hours,
    }))
    .max(16),
});

export const EnhancementsOut = z.strictObject({
  enhancements: z
    .array(z.strictObject({
      title: s(120),
      description: s(1000),
      category: loose(["feature", "scalability", "ux", "reliability", "security", "learning"], "feature"),
      scope: loose(["must_for_deadline", "stretch", "future_work"], "stretch", (r) => (/must|deadline/i.test(r) ? "must_for_deadline" : /future|later/i.test(r) ? "future_work" : null)),
      touches: z.array(s(16)).max(12),
      effort_low: z.number().min(0).max(5000),
      effort_likely: z.number().min(0).max(5000),
      effort_high: z.number().min(0).max(5000),
    }))
    .max(10),
});

export const SummariesOut = z.strictObject({
  summaries: z.array(z.strictObject({ subject: s(16), summary: s(1000) })).max(12),
  sections: z.array(z.strictObject({ section: z.number().int(), text: s(3000), mentions: z.array(s(16)).max(30) })).max(2),
});
