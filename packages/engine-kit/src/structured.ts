import { z } from "zod";
import { GatewayError, type ModelGateway, type ModelResult, type Tier, type CallMeta } from "@vision/gateway";

/**
 * A structured model call: the zod schema becomes the strict JSON Schema sent to the model,
 * and the answer is validated again with the same schema (the decoder may not enforce every
 * limit). An invalid answer is repaired at most twice (Engine Contracts 1.5).
 */
export interface StructuredCall<S extends z.ZodType> {
  tier: Tier;
  schemaName: string;
  schema: S;
  system: string;
  user: string;
  maxOutputTokens: number;
  reasoningEffort?: "low" | "medium" | "high";
  meta: CallMeta;
  signal?: AbortSignal;
  onWait?: (ms: number) => void;
}

export const MAX_REPAIRS = 2;

/**
 * A model-facing enum that cannot fail at the provider (D33): the model sees a plain string with
 * the allowed values as a hint; code maps its answer onto the list (exact, then by containment,
 * then `map`, then the fallback). Smaller models often name a close variant of an enum value.
 */
export function loose<const T extends readonly [string, ...string[]]>(values: T, fallback: T[number], map?: (raw: string) => T[number] | null) {
  return z
    .string()
    .min(1)
    .max(60)
    .describe(`One of: ${values.join(", ")}.`)
    .transform((raw): T[number] => {
      const c = raw.toLowerCase().trim().replace(/[\s-]+/g, "_");
      return values.find((v) => v === c) ?? map?.(c) ?? values.find((v) => v !== fallback && (c.includes(v) || (v.includes(c) && c.length >= 3))) ?? fallback;
    });
}

export function toStrictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const js = z.toJSONSchema(schema, { unrepresentable: "any", io: "input" }) as Record<string, unknown>;
  delete js.$schema;
  return js;
}

export async function callStructured<S extends z.ZodType>(gw: ModelGateway, c: StructuredCall<S>): Promise<{ data: z.infer<S>; calls: ModelResult[] }> {
  const jsonSchema = toStrictJsonSchema(c.schema);
  const calls: ModelResult[] = [];
  let user = c.user;
  for (let attempt = 0; attempt <= MAX_REPAIRS; attempt++) {
    let r: ModelResult;
    try {
      r = await gw.call({ tier: c.tier, system: c.system, user, schemaName: c.schemaName, schema: jsonSchema, maxOutputTokens: c.maxOutputTokens, reasoningEffort: c.reasoningEffort, meta: c.meta, signal: c.signal, onWait: c.onWait });
    } catch (err) {
      if (err instanceof GatewayError && err.kind === "invalid_output" && attempt < MAX_REPAIRS) {
        user = `${c.user}\n\nYour previous answer could not be used (${err.message}). Answer again, more briefly, within the schema.`;
        continue;
      }
      throw err;
    }
    calls.push(r);
    const parsed = c.schema.safeParse(r.data);
    if (parsed.success) return { data: parsed.data, calls };
    const problems = parsed.error.issues.slice(0, 12).map((i) => `- ${i.path.join(".")}: ${i.message}`).join("\n");
    user = `${c.user}\n\nYour previous answer broke these rules:\n${problems}\nAnswer again, fixing them.`;
  }
  throw new GatewayError("invalid_output", `the model's answer still broke the schema after ${MAX_REPAIRS} repairs`);
}
