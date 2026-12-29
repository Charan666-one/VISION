import { z } from "zod";

/**
 * Schema building blocks that follow the strict-compatible rules (Project Model Spec 1.2):
 * every field required, optional = nullable, closed enums, no free-form maps,
 * a length limit on every string.
 */

/** `string(n)`: short text, at most n characters. */
export const str = (n: number) => z.string().min(1).max(n);

/** `text(n)`: long text, at most n characters (limited Markdown subset). */
export const txt = (n: number) => z.string().min(1).max(n);

/** `X?`: the field is always present, but may be null. */
export const opt = <T extends z.ZodType>(schema: T) => schema.nullable();

/** ISO 8601 date (YYYY-MM-DD). */
export const date = () => z.iso.date();

/** ISO 8601 date-time. */
export const datetime = () => z.iso.datetime({ offset: true });

/**
 * A reference to another entity, by its readable key (e.g. "FR-012"), or, inside a
 * proposal, by a temporary reference to an entity created in the same proposal ("new:3").
 *
 * Implementation note (D26): payload references are stored as keys, not UUIDs. Keys are
 * assigned once, never change and are never reused within a project (Spec 1.3), so they
 * are stable identifiers; CORE materialises every reference into the relation table with
 * real entity ids (Spec 7.1).
 */
export const KEY_PATTERN = /^[A-Z]{2,4}-\d{3,}$/;
export const TEMP_REF_PATTERN = /^new:\d+$/;
export const ref = () =>
  z
    .string()
    .max(40)
    .refine((v) => KEY_PATTERN.test(v) || TEMP_REF_PATTERN.test(v), {
      message: "must be an entity key such as FR-012, or a temporary reference such as new:3",
    });

/** `Range<unit>`: low ≤ likely ≤ high (checked by gate G8 and by this refinement). */
export const range = () =>
  z
    .strictObject({
      low: z.number(),
      likely: z.number(),
      high: z.number(),
      unit: str(20),
    })
    .refine((r) => r.low <= r.likely && r.likely <= r.high, {
      message: "a range must satisfy low ≤ likely ≤ high",
    });

export const priority4 = z.enum(["must", "should", "could", "wont"]);
export const priority3 = z.enum(["must", "should", "could"]);
export const level3 = z.enum(["low", "medium", "high"]);
