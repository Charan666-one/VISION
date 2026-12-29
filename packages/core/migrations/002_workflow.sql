-- Workflow, jobs and checkpoint decisions (Workflow Spec 1–5, 9–10). Everything is persisted:
-- a restart loses nothing and a user can leave for days.

CREATE TABLE workflow_state (
  project_id      uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  state           text NOT NULL,
  -- queued | running | completed | incomplete | paused_budget | cancelled | waiting_input (stages);
  -- waiting | decided (checkpoints)
  status          text NOT NULL,
  run_number      integer NOT NULL DEFAULT 1,
  status_reason   text,
  -- The checkpoint a Refresh returns to after a reopen (Workflow Spec 6.4).
  return_to       text,
  -- The decision being applied while a checkpoint runs its decision tasks (Workflow Spec 3.1).
  decision        text,
  last_claimed_at timestamptz,
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE jobs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id    uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  stage         text NOT NULL,
  run_number    integer NOT NULL,
  task_group    integer NOT NULL,
  engine        text NOT NULL,
  task          text NOT NULL,
  input_version integer NOT NULL,
  status        text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  attempts      integer NOT NULL DEFAULT 0,
  max_attempts  integer NOT NULL DEFAULT 3,
  timeout_ms    integer NOT NULL,
  worker_id     text,
  lease_until   timestamptz,
  result        jsonb,
  error         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  started_at    timestamptz,
  finished_at   timestamptz,
  -- Idempotency key (Workflow Spec 4): submitting it again returns the existing job.
  UNIQUE (project_id, stage, run_number, engine, task, input_version)
);
CREATE INDEX jobs_claimable ON jobs(status, created_at) WHERE status IN ('queued', 'running');
CREATE INDEX jobs_project_stage ON jobs(project_id, stage, run_number);

-- The checkpoint decision log (D14; template Appendix D).
CREATE TABLE checkpoint_decisions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id       uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  checkpoint       text NOT NULL,
  decision         text NOT NULL,
  shown            jsonb NOT NULL,
  recommendation   text,
  differs_from_recommendation boolean NOT NULL,
  details          jsonb NOT NULL,
  actor            jsonb NOT NULL,
  project_version  integer NOT NULL,
  decided_at       timestamptz NOT NULL DEFAULT now()
);

-- Transitions and progress (Workflow Spec 9–10). In-app only in v1.
CREATE TABLE workflow_events (
  id         bigserial PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type       text NOT NULL,
  data       jsonb NOT NULL,
  at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX workflow_events_project ON workflow_events(project_id, id);
