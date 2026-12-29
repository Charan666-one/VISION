import type { Confidence, EntityStatus, EntityTypeName, ProducedBy, Provenance, Writer } from "@vision/model";

/** An entity as stored: the common envelope (Spec 2) plus CORE's bookkeeping. */
export interface StoredEntity {
  id: string;
  key: string;
  project_id: string;
  type: EntityTypeName;
  schema_version: string;
  branch: string;
  status: EntityStatus;
  version: number;
  payload: Record<string, unknown>;
  provenance: Provenance;
  confidence: Confidence;
  produced_by: ProducedBy;
  creator: Writer;
  user_edited_fields: string[];
  changeset_id: string;
  created_at: Date;
  updated_at: Date;
}

export interface StoredRelation {
  id: string;
  link_type: string;
  kind: "link" | "ref_field";
  from_id: string;
  to_id: string;
  from_key: string;
  to_key: string;
  added_version: number;
  removed_version: number | null;
}

export interface Suggestion {
  id: string;
  entity_key: string;
  base_version: number;
  payload: Record<string, unknown>;
  reason: string;
  proposed_by: ProducedBy;
  state: "pending" | "accepted" | "declined" | "outdated";
}

/** Schema version stamped on every entity (Spec 2: `schema_version`). */
export const SCHEMA_VERSION = "software-1.2";
