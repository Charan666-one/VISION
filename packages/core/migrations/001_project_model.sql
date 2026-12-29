-- Project Model store (Architecture 6, Project Model Spec 2–4).
-- History is append-only: entity_versions and changesets are never updated or deleted,
-- except when a whole project is deleted (D15).

CREATE TABLE users (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL CHECK (length(display_name) <= 80),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE projects (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id        uuid NOT NULL REFERENCES users(id),
  title           text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  current_version integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX projects_owner ON projects(owner_id);

-- Keys are assigned once and never reused, even after retirement (Spec 1.3).
CREATE TABLE key_counters (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  prefix     text NOT NULL,
  last       integer NOT NULL,
  PRIMARY KEY (project_id, prefix)
);

CREATE TABLE changesets (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch          text NOT NULL DEFAULT 'main',
  project_version integer NOT NULL,
  origin          text NOT NULL CHECK (origin IN ('engine_proposal', 'checkpoint_decision', 'user_edit', 'system')),
  origin_ref      text,
  actor           jsonb NOT NULL,
  operations      jsonb NOT NULL,
  committed_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, branch, project_version)
);

CREATE TABLE entities (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id         uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  key                text NOT NULL,
  type               text NOT NULL,
  schema_version     text NOT NULL,
  branch             text NOT NULL DEFAULT 'main',
  status             text NOT NULL CHECK (status IN ('proposed', 'confirmed', 'stale', 'rejected', 'superseded')),
  version            integer NOT NULL,
  payload            jsonb NOT NULL,
  provenance         jsonb NOT NULL,
  confidence         jsonb NOT NULL,
  produced_by        jsonb NOT NULL,
  -- The writer that created the entity (rule R3, Engine Contracts 2.1).
  creator            text NOT NULL,
  -- Fields the user edited; engines may only suggest changes to them (Spec 3.3).
  user_edited_fields text[] NOT NULL DEFAULT '{}',
  changeset_id       uuid NOT NULL REFERENCES changesets(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, branch, key)
);
CREATE INDEX entities_type ON entities(project_id, branch, type, status);

CREATE TABLE entity_versions (
  entity_id       uuid NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  version         integer NOT NULL,
  project_version integer NOT NULL,
  status          text NOT NULL,
  payload         jsonb NOT NULL,
  provenance      jsonb NOT NULL,
  confidence      jsonb NOT NULL,
  produced_by     jsonb NOT NULL,
  changeset_id    uuid NOT NULL REFERENCES changesets(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_id, version)
);
CREATE INDEX entity_versions_pv ON entity_versions(entity_id, project_version);

-- Links, and reference fields materialised as edges (Spec 7.1). A relation is active
-- between the version that added it and the version that removed it.
CREATE TABLE relations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  branch          text NOT NULL DEFAULT 'main',
  link_type       text NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('link', 'ref_field')),
  from_id         uuid NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  to_id           uuid NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  added_version   integer NOT NULL,
  removed_version integer
);
CREATE INDEX relations_from ON relations(project_id, branch, from_id) WHERE removed_version IS NULL;
CREATE INDEX relations_to ON relations(project_id, branch, to_id) WHERE removed_version IS NULL;
CREATE UNIQUE INDEX relations_unique_active ON relations(project_id, branch, link_type, from_id, to_id) WHERE removed_version IS NULL;

-- Suggested changes to confirmed or user-edited content (Spec 3.3), shown at the next checkpoint.
CREATE TABLE suggestions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  entity_id    uuid NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  base_version integer NOT NULL,
  payload      jsonb NOT NULL,
  reason       text NOT NULL,
  proposed_by  jsonb NOT NULL,
  state        text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'accepted', 'declined', 'outdated')),
  changeset_id uuid NOT NULL REFERENCES changesets(id),
  resolved_at  timestamptz
);
CREATE INDEX suggestions_pending ON suggestions(project_id) WHERE state = 'pending';

-- Every proposal outcome, including rejections by pipeline step (Architecture 8: observability).
CREATE TABLE proposal_log (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  writer       text NOT NULL,
  task_id      text,
  outcome      text NOT NULL CHECK (outcome IN ('committed', 'rejected')),
  step         integer,
  issues       jsonb NOT NULL,
  changeset_id uuid REFERENCES changesets(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);
