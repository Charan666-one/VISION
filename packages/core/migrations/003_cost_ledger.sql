-- The cost ledger (D18, Architecture 5.1): every model call, with tokens, cost and latency.
CREATE TABLE cost_ledger (
  id             bigserial PRIMARY KEY,
  project_id     uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  job_id         uuid REFERENCES jobs(id) ON DELETE SET NULL,
  engine         text NOT NULL,
  task           text NOT NULL,
  prompt_version text NOT NULL,
  tier           text NOT NULL,
  model_id       text NOT NULL,
  input_tokens   integer NOT NULL,
  output_tokens  integer NOT NULL,
  cost_usd       numeric(12, 6) NOT NULL,
  latency_ms     integer NOT NULL,
  outcome        text NOT NULL CHECK (outcome IN ('ok', 'error')),
  error          text,
  at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cost_ledger_project ON cost_ledger(project_id);
