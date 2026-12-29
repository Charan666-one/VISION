import type { ProducedBy } from "@vision/model";
import { inTransaction, type Db, type Tx } from "./db/pool";
import { submitProposal } from "./pipeline/submit";
import type { SubmitResult } from "./pipeline/types";
import { listEntities } from "./store/read";
import type { StoredEntity } from "./store/types";
import { changedFields, lockProject, openChangeset, syncRefRelations, updateEntity } from "./store/write";

/**
 * The user's decisions at a checkpoint that are not content edits (content edits go through
 * the proposal pipeline with writer "user"). Each call is one changeset (Spec 4.1).
 */

export const userActor = (userId: string): ProducedBy => ({ actor_type: "user", actor: userId, prompt_version: null, model_id: null });

/** proposed → confirmed, and stale → confirmed when the user re-confirms it unchanged (Spec 3.2). */
export async function confirmEntities(
  db: Db,
  projectId: string,
  keys: readonly string[],
  actor: ProducedBy,
  decisionRef: string | null = null,
): Promise<{ projectVersion: number; confirmed: string[] }> {
  return inTransaction(db, (tx) => confirmEntitiesTx(tx, projectId, keys, actor, decisionRef));
}

/** confirmEntities inside a caller's transaction. */
export async function confirmEntitiesTx(
  tx: Tx,
  projectId: string,
  keys: readonly string[],
  actor: ProducedBy,
  decisionRef: string | null = null,
): Promise<{ projectVersion: number; confirmed: string[] }> {
  {
    const version = (await lockProject(tx, projectId)) + 1;
    const all = new Map((await listEntities(tx, projectId)).map((e) => [e.key, e]));
    const targets: StoredEntity[] = [];
    for (const key of keys) {
      const e = all.get(key);
      if (!e) throw new Error(`${key} does not exist`);
      if (e.status === "confirmed") continue;
      if (e.status !== "proposed" && e.status !== "stale") throw new Error(`${key} is ${e.status} and cannot be confirmed`);
      targets.push(e);
    }
    if (!targets.length) return { projectVersion: version - 1, confirmed: [] };
    const cs = await openChangeset(tx, projectId, version, "checkpoint_decision", decisionRef, actor, [
      { op: "confirm", keys: targets.map((t) => t.key) },
    ]);
    for (const t of targets) await updateEntity(tx, t, cs, version, { status: "confirmed" });
    return { projectVersion: version, confirmed: targets.map((t) => t.key) };
  }
}

/** Accepting applies the suggested payload and confirms the entity; declining leaves it unchanged. */
export async function resolveSuggestion(
  db: Db,
  projectId: string,
  suggestionId: string,
  accept: boolean,
  actor: ProducedBy,
  decisionRef: string | null = null,
): Promise<{ projectVersion: number }> {
  return inTransaction(db, async (tx) => {
    const current = await lockProject(tx, projectId);
    const { rows } = await tx.query(
      `SELECT s.*, e.key FROM suggestions s JOIN entities e ON e.id = s.entity_id WHERE s.id = $1 AND s.project_id = $2 FOR UPDATE`,
      [suggestionId, projectId],
    );
    const s = rows[0];
    if (!s) throw new Error(`suggestion ${suggestionId} not found`);
    if (s.state !== "pending") throw new Error(`suggestion is already ${s.state}`);
    if (!accept) {
      await tx.query(`UPDATE suggestions SET state = 'declined', resolved_at = now() WHERE id = $1`, [suggestionId]);
      return { projectVersion: current };
    }
    const all = await listEntities(tx, projectId);
    const target = all.find((e) => e.key === s.key)!;
    if (target.version !== s.base_version) {
      await tx.query(`UPDATE suggestions SET state = 'outdated', resolved_at = now() WHERE id = $1`, [suggestionId]);
      throw new Error(`${s.key} changed since the suggestion was made; it is now outdated`);
    }
    const version = current + 1;
    const cs = await openChangeset(tx, projectId, version, "checkpoint_decision", decisionRef, actor, [
      { op: "accept_suggestion", key: s.key, suggestion: suggestionId },
    ]);
    const updated = await updateEntity(tx, target, cs, version, {
      payload: s.payload,
      status: "confirmed",
      // The engine wrote the content; the user accepted it.
      producedBy: s.proposed_by,
      addUserEditedFields: changedFields(target.payload, s.payload),
    });
    await tx.query(`UPDATE suggestions SET state = 'accepted', resolved_at = now() WHERE id = $1`, [suggestionId]);
    const ids = new Map(all.map((e) => [e.key, e.id]));
    await syncRefRelations(tx, projectId, updated, version, (k) => ids.get(k));
    return { projectVersion: version };
  });
}

/** The resolution recorded when the user chooses "Let VISION assume" (Workflow Spec 3.1). */
export const LET_VISION_ASSUME = "Let VISION assume.";

export type Answer = { key: string; answer: string } | { key: string; assume: true } | { key: string; skip: true };

/**
 * Records the user's answers to checkpoint questions (OpenQuestion state and resolution are
 * owned by CORE and the user). "Assume" and "skip" are answers too: skip defers the question.
 */
export async function answerQuestions(db: Db, projectId: string, answers: readonly Answer[], actor: ProducedBy): Promise<SubmitResult> {
  const all = new Map((await listEntities(db, projectId, { types: ["OpenQuestion"] })).map((e) => [e.key, e]));
  const operations = answers.map((a) => {
    const q = all.get(a.key);
    if (!q) throw new Error(`${a.key} is not a question in this project`);
    const resolution = "answer" in a ? a.answer : "assume" in a ? LET_VISION_ASSUME : null;
    return {
      op: "update",
      id: q.key,
      base_version: q.version,
      payload: { ...q.payload, state: "skip" in a ? "deferred" : "answered", resolution },
      provenance: { kind: "user_stated", excerpt_refs: [], assumption_refs: [], basis_note: null },
      confidence: { level: "high", justification: "The user's answer." },
    };
  });
  return submitProposal(db, { projectId, writer: "user", producedBy: actor, origin: "checkpoint_decision" }, {
    engine: "user", task_id: "answers", input_version: 0, operations, open_questions: [], notes: null,
  });
}
