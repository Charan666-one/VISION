import { ACTIVE_STATUSES, type EntityTypeName } from "@vision/model";
import { listEntities, listRelations, type Db, type StoredEntity, type StoredRelation } from "@vision/core";

/**
 * The slice (Engine Contracts 1.2): CORE assembles exactly the entities a task may read,
 * active only, keyed by readable keys, with user-confirmed content marked.
 */
export interface Slice {
  entities: StoredEntity[];
  relations: StoredRelation[];
  byKey: Map<string, StoredEntity>;
  ofType: (t: EntityTypeName) => StoredEntity[];
}

export async function buildSlice(db: Db, projectId: string, types: readonly EntityTypeName[]): Promise<Slice> {
  const entities = (await listEntities(db, projectId, { types, statuses: ACTIVE_STATUSES })).sort(byKeyOrder);
  const keys = new Set(entities.map((e) => e.key));
  const relations = (await listRelations(db, projectId)).filter((r) => keys.has(r.from_key) && keys.has(r.to_key));
  const byKey = new Map(entities.map((e) => [e.key, e]));
  return { entities, relations, byKey, ofType: (t) => entities.filter((e) => e.type === t) };
}

function byKeyOrder(a: StoredEntity, b: StoredEntity) {
  const [pa, na] = a.key.split("-");
  const [pb, nb] = b.key.split("-");
  return pa === pb ? Number(na) - Number(nb) : (pa ?? "").localeCompare(pb ?? "");
}

/**
 * Compact serialisation: one block per entity with key, type, status, provenance kind and payload.
 * Confirmed entities are marked so the engine knows to suggest, never update (Spec 3.3).
 */
export function serialize(entities: readonly StoredEntity[], relations: readonly StoredRelation[] = []): string {
  const lines = entities.map((e) => {
    const mark = e.status === "confirmed" ? " · CONFIRMED BY USER (do not change; suggest only)" : e.status === "stale" ? " · NEEDS REFRESH" : "";
    return `[${e.key}] ${e.type} · ${e.provenance.kind}${mark}\n  ${JSON.stringify(e.payload)}`;
  });
  const links = relations.filter((r) => r.kind === "link").map((r) => `${r.from_key} ${r.link_type} ${r.to_key}`);
  return [...lines, ...(links.length ? ["Links:", ...links.map((l) => `  ${l}`)] : [])].join("\n");
}
