import {
  REGISTRY,
  TEMP_REF_PATTERN,
  type Confidence,
  type EntityStatus,
  type EntityTypeName,
  type ProducedBy,
  type Provenance,
  type Writer,
} from "@vision/model";
import type { Tx } from "../db/pool";
import { SCHEMA_VERSION, type StoredEntity } from "./types";

/**
 * Low-level writes used inside one transaction. Callers hold the project row lock
 * (`lockProject`), so versions and keys are assigned without races.
 */

export async function lockProject(tx: Tx, projectId: string): Promise<number> {
  const { rows } = await tx.query(`SELECT current_version FROM projects WHERE id = $1 FOR UPDATE`, [projectId]);
  if (!rows[0]) throw new Error(`project ${projectId} not found`);
  return rows[0].current_version as number;
}

/** Opens the changeset for the next project version (Spec 4.1). */
export async function openChangeset(
  tx: Tx,
  projectId: string,
  version: number,
  origin: string,
  originRef: string | null,
  actor: ProducedBy,
  operations: unknown[],
): Promise<string> {
  const { rows } = await tx.query(
    `INSERT INTO changesets(project_id, project_version, origin, origin_ref, actor, operations)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [projectId, version, origin, originRef, actor, JSON.stringify(operations)],
  );
  await tx.query(`UPDATE projects SET current_version = $2 WHERE id = $1`, [projectId, version]);
  return rows[0].id as string;
}

/** Next key for a type: prefix + at least 3 digits, never reused (Spec 1.3). */
export async function nextKey(tx: Tx, projectId: string, type: EntityTypeName): Promise<string> {
  const prefix = REGISTRY[type].prefix;
  const { rows } = await tx.query(
    `INSERT INTO key_counters(project_id, prefix, last) VALUES ($1, $2, 1)
     ON CONFLICT (project_id, prefix) DO UPDATE SET last = key_counters.last + 1 RETURNING last`,
    [projectId, prefix],
  );
  return `${prefix}-${String(rows[0].last).padStart(3, "0")}`;
}

export interface NewEntity {
  key: string;
  type: EntityTypeName;
  status: EntityStatus;
  payload: Record<string, unknown>;
  provenance: Provenance;
  confidence: Confidence;
  producedBy: ProducedBy;
  creator: Writer;
  userEditedFields?: string[];
}

export async function insertEntity(
  tx: Tx,
  projectId: string,
  changesetId: string,
  projectVersion: number,
  e: NewEntity,
): Promise<StoredEntity> {
  const { rows } = await tx.query(
    `INSERT INTO entities(project_id, key, type, schema_version, status, version, payload, provenance, confidence,
                          produced_by, creator, user_edited_fields, changeset_id)
     VALUES ($1, $2, $3, $4, $5, 1, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
    [projectId, e.key, e.type, SCHEMA_VERSION, e.status, e.payload, e.provenance, e.confidence, e.producedBy, e.creator,
      e.userEditedFields ?? [], changesetId],
  );
  const stored = rows[0] as StoredEntity;
  await insertVersion(tx, stored, projectVersion);
  return stored;
}

export interface EntityChange {
  status?: EntityStatus;
  payload?: Record<string, unknown>;
  provenance?: Provenance;
  confidence?: Confidence;
  producedBy?: ProducedBy;
  addUserEditedFields?: string[];
}

/** Writes a new version of an entity (version + 1) and records it in the history. */
export async function updateEntity(
  tx: Tx,
  current: StoredEntity,
  changesetId: string,
  projectVersion: number,
  change: EntityChange,
): Promise<StoredEntity> {
  const edited = [...new Set([...current.user_edited_fields, ...(change.addUserEditedFields ?? [])])];
  const { rows } = await tx.query(
    `UPDATE entities SET status = $2, version = version + 1, payload = $3, provenance = $4, confidence = $5,
            produced_by = $6, user_edited_fields = $7, changeset_id = $8, updated_at = now()
      WHERE id = $1 RETURNING *`,
    [current.id, change.status ?? current.status, change.payload ?? current.payload, change.provenance ?? current.provenance,
      change.confidence ?? current.confidence, change.producedBy ?? current.produced_by, edited, changesetId],
  );
  const stored = rows[0] as StoredEntity;
  await insertVersion(tx, stored, projectVersion);
  // A pending suggestion was made against the old version; it no longer applies cleanly.
  if (change.payload) {
    await tx.query(`UPDATE suggestions SET state = 'outdated', resolved_at = now() WHERE entity_id = $1 AND state = 'pending'`, [
      current.id,
    ]);
  }
  return stored;
}

async function insertVersion(tx: Tx, e: StoredEntity, projectVersion: number) {
  await tx.query(
    `INSERT INTO entity_versions(entity_id, version, project_version, status, payload, provenance, confidence, produced_by, changeset_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [e.id, e.version, projectVersion, e.status, e.payload, e.provenance, e.confidence, e.produced_by, e.changeset_id],
  );
}

/**
 * Materialises an entity's reference fields as edges (Spec 7.1): its payload ref fields
 * (`ref:<field>`), its evidence (`evidenced_by`) and its assumptions (`ref:assumption_refs`).
 * Replaces the previous set, so the edges always mirror the current payload.
 */
export async function syncRefRelations(
  tx: Tx,
  projectId: string,
  entity: StoredEntity,
  projectVersion: number,
  idByKey: (key: string) => string | undefined,
): Promise<void> {
  await tx.query(
    `UPDATE relations SET removed_version = $3
      WHERE project_id = $1 AND from_id = $2 AND kind = 'ref_field' AND removed_version IS NULL`,
    [projectId, entity.id, projectVersion],
  );
  const edges: [string, string][] = [];
  for (const rf of REGISTRY[entity.type].refFields) {
    const v = entity.payload[rf.field];
    for (const key of Array.isArray(v) ? v : v ? [v] : []) edges.push([`ref:${rf.field}`, key as string]);
  }
  for (const key of entity.provenance.excerpt_refs) edges.push(["evidenced_by", key]);
  for (const key of entity.provenance.assumption_refs) edges.push(["ref:assumption_refs", key]);
  for (const [linkType, key] of edges) {
    const to = idByKey(key);
    if (!to) throw new Error(`internal: unresolved reference ${key} survived validation`);
    await insertRelation(tx, projectId, linkType, "ref_field", entity.id, to, projectVersion);
  }
}

export async function insertRelation(
  tx: Tx,
  projectId: string,
  linkType: string,
  kind: "link" | "ref_field",
  fromId: string,
  toId: string,
  projectVersion: number,
): Promise<void> {
  await tx.query(
    `INSERT INTO relations(project_id, link_type, kind, from_id, to_id, added_version)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (project_id, branch, link_type, from_id, to_id) WHERE removed_version IS NULL DO NOTHING`,
    [projectId, linkType, kind, fromId, toId, projectVersion],
  );
}

export async function removeLink(
  tx: Tx,
  projectId: string,
  linkType: string,
  fromId: string,
  toId: string,
  projectVersion: number,
): Promise<number> {
  const r = await tx.query(
    `UPDATE relations SET removed_version = $5
      WHERE project_id = $1 AND link_type = $2 AND from_id = $3 AND to_id = $4 AND kind = 'link' AND removed_version IS NULL`,
    [projectId, linkType, fromId, toId, projectVersion],
  );
  return r.rowCount ?? 0;
}

/** Replaces temporary references ("new:3") with assigned keys anywhere in a value. */
export function substituteRefs<T>(value: T, keyOf: (tempRef: string) => string | undefined): T {
  if (typeof value === "string") return (TEMP_REF_PATTERN.test(value) ? (keyOf(value) ?? value) : value) as T;
  if (Array.isArray(value)) return value.map((v) => substituteRefs(v, keyOf)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, substituteRefs(v, keyOf)])) as T;
  }
  return value;
}

/** JSON with sorted keys: PostgreSQL's jsonb reorders keys, so comparisons must not depend on order. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

export function changedFields(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter((k) => canonical(before[k]) !== canonical(after[k]));
}
