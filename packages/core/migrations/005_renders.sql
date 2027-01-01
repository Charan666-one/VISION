-- HOLO's render artefacts (Engine Contracts 11; Workflow Spec 3, Render; D38). HOLO writes nothing
-- to the Project Model: a render is the document model of one model version, and an export is
-- one file made from a render. Files are kept in the database in v1 (local only, D10); object
-- storage replaces the bytea column when VISION is hosted.

CREATE TABLE renders (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id    uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  render_number integer NOT NULL,
  model_version integer NOT NULL,
  template      text NOT NULL,
  document      jsonb NOT NULL,
  checks        jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, render_number)
);

CREATE TABLE exports (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  render_id    uuid NOT NULL REFERENCES renders(id) ON DELETE CASCADE,
  format       text NOT NULL CHECK (format IN ('pdf', 'docx', 'markdown')),
  status       text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  attempts     integer NOT NULL DEFAULT 0,
  worker_id    text,
  lease_until  timestamptz,
  filename     text,
  mime         text,
  bytes        bytea,
  size         integer,
  -- The cross-format check (Blueprint Template 7): the counts this file was made with.
  counts       jsonb,
  error        text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz
);
-- At most one live request per render and format; a failed one can be asked for again.
CREATE UNIQUE INDEX exports_one_live ON exports(render_id, format) WHERE status <> 'failed';
CREATE INDEX exports_claimable ON exports(status, requested_at) WHERE status IN ('queued', 'running');
