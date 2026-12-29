import { z } from "zod";
import { KEY_PATTERN, type Confidence, type Provenance } from "@vision/model";
import type { SubmitResult, TaskContext } from "@vision/core";

/**
 * Helpers that turn a model's answer into proposal operations. The model never handles keys,
 * versions or temp refs: code does ("the model proposes, code decides").
 */

/** What every model-written item carries, so provenance and confidence are never left out (Engine Contracts 1.4). */
export const Basis = z.strictObject({
  kind: z.enum(["user_stated", "inference", "assumption"]),
  note: z.string().min(1).max(300),
  confidence: z.enum(["low", "medium", "high"]),
  /** Local ids of assumptions this item rests on (required when kind = assumption). */
  assumption_ids: z.array(z.string().max(20)).max(5),
});
export type Basis = z.infer<typeof Basis>;

/**
 * Models often write keys with typographic hyphens or spaces ("OBJ‑001", "OBJ – 001").
 * Keys in model text are normalised to the canonical form before they are used or stored.
 */
const KEYLIKE = /\b([A-Z]{2,4})\s?[\u2010-\u2015\u2212-]\s?(\d{3,})\b/g;
export function normalizeKeys(text: string): string {
  return text.replace(KEYLIKE, "$1-$2");
}

/** Maps a model's local ids ("O1") and existing keys ("OBJ-003") to temp refs or keys. */
export class RefMap {
  private next = 1;
  private local = new Map<string, string>();
  constructor(private existing: ReadonlySet<string>) {}

  /** Registers a new item under its local id; returns its temp ref. */
  add(localId: string | null): string {
    const ref = `new:${this.next++}`;
    if (localId) this.local.set(localId.trim(), ref);
    return ref;
  }

  /** Resolves a reference; unknown references are dropped, not guessed. */
  resolve(id: string): string | null {
    const t = normalizeKeys(id.trim());
    if (KEY_PATTERN.test(t) && this.existing.has(t)) return t;
    return this.local.get(t) ?? null;
  }

  resolveAll(ids: readonly string[]): string[] {
    return [...new Set(ids.map((i) => this.resolve(i)).filter((x): x is string => x !== null))];
  }
}

/** Provenance from a basis. An "assumption" with no resolvable assumption becomes an inference, saying so. */
export function provenanceOf(b: Basis, refs: RefMap): { provenance: Provenance; confidence: Confidence } {
  const assumption_refs = refs.resolveAll(b.assumption_ids);
  const kind = b.kind === "assumption" && assumption_refs.length === 0 ? "inference" : b.kind;
  return {
    provenance: { kind, excerpt_refs: [], assumption_refs, basis_note: b.note },
    confidence: { level: b.confidence, justification: b.note.slice(0, 300) },
  };
}

export type Op = Record<string, unknown> & { op: string };

/**
 * Submits operations in batches of at most 60 (Spec 13), creates before links, replacing
 * temp refs with the keys earlier batches were given. Stops at the first rejection.
 */
export async function submitInBatches(
  ctx: TaskContext,
  engine: string,
  ops: Op[],
  extra: { open_questions?: unknown[]; notes?: string | null } = {},
): Promise<{ ok: true; keys: Record<string, string>; questions: string[] } | { ok: false; result: SubmitResult | { status: "discarded" } }> {
  const keys: Record<string, string> = {};
  const questions: string[] = [];
  const order = (o: Op) => (o.op === "retire" ? 0 : o.op === "create" ? 1 : o.op === "update" || o.op === "suggest" ? 2 : 3);
  const sorted = [...ops].sort((a, b) => order(a) - order(b));
  const batches: Op[][] = [];
  for (const op of sorted) {
    const last = batches.at(-1);
    // A batch never mixes creates with the links that need their keys.
    if (!last || last.length >= 60 || (order(op) === 3 && last.some((o) => order(o) === 1))) batches.push([op]);
    else last.push(op);
  }
  if (!batches.length) batches.push([]);
  for (let b = 0; b < batches.length; b++) {
    const subst = JSON.parse(JSON.stringify(batches[b]), (_k, v) => (typeof v === "string" && keys[v] ? keys[v] : v));
    const isLast = b === batches.length - 1;
    const r = await ctx.submit({
      engine: `${engine} 1.0`,
      task_id: `${ctx.job.id}:${b}`,
      input_version: ctx.job.input_version,
      operations: subst,
      open_questions: isLast ? (extra.open_questions ?? []) : [],
      notes: isLast ? (extra.notes ?? null) : null,
    });
    if (r.status !== "committed") return { ok: false, result: r };
    Object.assign(keys, r.keys);
    questions.push(...r.questions);
  }
  return { ok: true, keys, questions };
}

/** A readable failure reason for a rejected proposal (shown to the user in plain language, Workflow Spec 7.3). */
export function describeRejection(r: SubmitResult | { status: "discarded" }): string {
  if (r.status === "discarded") return "the stage was cancelled";
  if (r.status === "committed") return "committed";
  return `proposal rejected at step ${r.step}: ${r.issues.slice(0, 3).map((i) => i.message).join("; ")}`;
}
