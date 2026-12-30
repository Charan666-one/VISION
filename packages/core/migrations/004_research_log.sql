-- The Research Gateway's log (Engine Contracts 5, D11): every search and every fetched page,
-- with the text that quotes were checked against, and why a page was dropped. The Source and
-- SourceExcerpt entities point at what was kept; this table makes each one auditable.
CREATE TABLE research_log (
  id          bigserial PRIMARY KEY,
  project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  job_id      uuid REFERENCES jobs(id) ON DELETE SET NULL,
  adapter     text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('search', 'fetch')),
  query       text,
  url         text,
  outcome     text NOT NULL CHECK (outcome IN ('ok', 'failed', 'unavailable', 'dropped_guard', 'dropped_irrelevant', 'dropped_unresolved', 'duplicate', 'kept')),
  note        text,
  content     text,
  source_key  text,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX research_log_project ON research_log(project_id, at);
