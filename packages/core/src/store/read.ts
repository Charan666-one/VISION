import { ACTIVE_STATUSES, type EntityStatus, type EntityTypeName } from "@vision/model";
import type { Db, Tx } from "../db/pool";
import type { StoredEntity, StoredRelation, Suggestion } from "./types";

type Q = Db | Tx;

export interface EntityFilter {
  types?: readonly EntityTypeName[];
  statuses?: readonly EntityStatus[];
  /** Read the project as it was at this version (Spec 4.2). Omit for the current state. */
  atVersion?: number;
}

/** Entities on the main branch, current or at a past project version. Ordered by key. */
export async function listEntities(q: Q, projectId: string, filter: EntityFilter = {}): Promise<StoredEntity[]> {
  const params: unknown[] = [projectId];
  const where: string[] = [];
  if (filter.types?.length) {
    params.push(filter.types);
    where.push(`type = ANY($${params.length})`);
  }
  if (filter.statuses?.length) {
    params.push(filter.statuses);
    where.push(`status = ANY($${params.length})`);
  }
  const extra = where.length ? `AND ${where.join(" AND ")}` : "";
  if (filter.atVersion === undefined) {
    const { rows } = await q.query(
      `SELECT * FROM entities WHERE project_id = $1 AND branch = 'main' ${extra} ORDER BY type, key`,
      params,
    );
    return rows as StoredEntity[];
  }
  params.push(filter.atVersion);
  const { rows } = await q.query(
    `SELECT * FROM (
       SELECT DISTINCT ON (e.id)
         e.id, e.key, e.project_id, e.type, e.schema_version, e.branch, e.creator, e.created_at,
         v.status, v.version, v.payload, v.provenance, v.confidence, v.produced_by, v.changeset_id,
         v.created_at AS updated_at, e.user_edited_fields
       FROM entities e JOIN entity_versions v ON v.entity_id = e.id
       WHERE e.project_id = $1 AND e.branch = 'main' AND v.project_version <= $${params.length}
       ORDER BY e.id, v.version DESC
     ) s WHERE true ${extra} ORDER BY type, key`,
    params,
  );
  return rows as StoredEntity[];
}

export async function getEntity(q: Q, projectId: string, key: string): Promise<StoredEntity | null> {
  const { rows } = await q.query(`SELECT * FROM entities WHERE project_id = $1 AND branch = 'main' AND key = $2`, [
    projectId,
    key,
  ]);
  return (rows[0] as StoredEntity | undefined) ?? null;
}

/** Active entities (proposed, confirmed, stale): the ones the blueprint shows. */
export const listActive = (q: Q, projectId: string, types?: readonly EntityTypeName[]) =>
  listEntities(q, projectId, { types, statuses: ACTIVE_STATUSES });

export async function listRelations(
  q: Q,
  projectId: string,
  opts: { atVersion?: number; linkTypes?: readonly string[] } = {},
): Promise<StoredRelation[]> {
  const params: unknown[] = [projectId];
  let when = "r.removed_version IS NULL";
  if (opts.atVersion !== undefined) {
    params.push(opts.atVersion);
    when = `r.added_version <= $2 AND (r.removed_version IS NULL OR r.removed_version > $2)`;
  }
  let types = "";
  if (opts.linkTypes?.length) {
    params.push(opts.linkTypes);
    types = `AND r.link_type = ANY($${params.length})`;
  }
  const { rows } = await q.query(
    `SELECT r.id, r.link_type, r.kind, r.from_id, r.to_id, r.added_version, r.removed_version,
            f.key AS from_key, t.key AS to_key
       FROM relations r JOIN entities f ON f.id = r.from_id JOIN entities t ON t.id = r.to_id
      WHERE r.project_id = $1 AND r.branch = 'main' AND ${when} ${types}
      ORDER BY r.link_type, f.key, t.key`,
    params,
  );
  return rows as StoredRelation[];
}

export async function entityHistory(q: Q, projectId: string, key: string) {
  const { rows } = await q.query(
    `SELECT v.version, v.project_version, v.status, v.payload, v.produced_by, v.created_at
       FROM entity_versions v JOIN entities e ON e.id = v.entity_id
      WHERE e.project_id = $1 AND e.key = $2 ORDER BY v.version`,
    [projectId, key],
  );
  return rows as { version: number; project_version: number; status: EntityStatus; payload: unknown }[];
}

export async function listSuggestions(q: Q, projectId: string, state: Suggestion["state"] = "pending"): Promise<Suggestion[]> {
  const { rows } = await q.query(
    `SELECT s.id, e.key AS entity_key, s.base_version, s.payload, s.reason, s.proposed_by, s.state
       FROM suggestions s JOIN entities e ON e.id = s.entity_id
      WHERE s.project_id = $1 AND s.state = $2 ORDER BY e.key`,
    [projectId, state],
  );
  return rows as Suggestion[];
}

export async function projectVersion(q: Q, projectId: string): Promise<number> {
  const { rows } = await q.query(`SELECT current_version FROM projects WHERE id = $1`, [projectId]);
  if (!rows[0]) throw new Error(`project ${projectId} not found`);
  return rows[0].current_version as number;
}
