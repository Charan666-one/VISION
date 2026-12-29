import type { Writer } from "./actors";
import { REGISTRY, SECTION_OWNERS, type EntityTypeName } from "./registry";

/**
 * Ownership rules R1–R4 (Engine Contracts 2.1), evaluated against the registry.
 * The user is not bound by them: the user may edit any field at a checkpoint (Spec 12).
 * When the user may act is decided by the workflow, not here.
 */

export function canCreate(writer: Writer, type: EntityTypeName): boolean {
  if (writer === "user") return true;
  return REGISTRY[type].ownership.creators.includes(writer);
}

/** Fields on a new entity that the writer must leave at their initial value (owned by others, or derived). */
export function reservedOnCreate(writer: Writer, type: EntityTypeName): Record<string, unknown> {
  const o = REGISTRY[type].ownership;
  const out: Record<string, unknown> = {};
  for (const [field, f] of Object.entries(o.fields)) {
    if (writer !== "user" && !f.owners.includes(writer)) out[field] = f.initial;
  }
  for (const field of o.derived) out[field] = null;
  return out;
}

export type EditableFields = { kind: "all" } | { kind: "only"; fields: readonly string[] } | { kind: "none" };

/**
 * Which fields `writer` may change on an existing entity of `type` that was created by `creator`.
 * - The user: all fields (checkpoint rules apply in the workflow).
 * - The type's writer (R1), or the entity's creator for creator-owned types (R3): every field
 *   except those owned by others (R2) and derived ones.
 * - A field owner (R2): only its own fields.
 */
export function editableFields(writer: Writer, type: EntityTypeName, creator: Writer): EditableFields {
  if (writer === "user") return { kind: "all" };
  const o = REGISTRY[type].ownership;
  const ownFields = Object.entries(o.fields)
    .filter(([, f]) => f.owners.includes(writer))
    .map(([k]) => k);
  const isMainWriter = o.creatorOwned ? writer === creator : o.creators.includes(writer);
  if (isMainWriter) {
    const blocked = new Set([
      ...Object.entries(o.fields)
        .filter(([, f]) => !f.owners.includes(writer))
        .map(([k]) => k),
      ...o.derived,
    ]);
    return blocked.size === 0 ? { kind: "all" } : { kind: "only", fields: allFieldsExcept(type, blocked) };
  }
  return ownFields.length > 0 ? { kind: "only", fields: ownFields } : { kind: "none" };
}

function allFieldsExcept(type: EntityTypeName, blocked: Set<string>): string[] {
  const schema = REGISTRY[type].payload as unknown as { shape?: Record<string, unknown> } | null;
  const keys = schema?.shape ? Object.keys(schema.shape) : [];
  return keys.filter((k) => !blocked.has(k));
}

/** SectionNarratives may be written only by the section's owner (plan Section 5, E10). */
export function canWriteSection(writer: Writer, section: number): boolean {
  return writer === "user" || SECTION_OWNERS[section] === writer;
}
