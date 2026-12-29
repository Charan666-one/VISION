import type { Db } from "./db/pool";

/** The PostgreSQL cost ledger, in the shape the Model Gateway meters into (D18). */
export interface LedgerRow {
  projectId: string;
  jobId: string | null;
  engine: string;
  task: string;
  promptVersion: string;
  tier: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  outcome: "ok" | "error";
  error: string | null;
}

export function dbMeter(db: Db) {
  return {
    async record(e: LedgerRow) {
      await db.query(
        `INSERT INTO cost_ledger(project_id, job_id, engine, task, prompt_version, tier, model_id, input_tokens, output_tokens, cost_usd, latency_ms, outcome, error)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [e.projectId, e.jobId, e.engine, e.task, e.promptVersion, e.tier, e.modelId, e.inputTokens, e.outputTokens, e.costUsd, e.latencyMs, e.outcome, e.error],
      );
    },
    async spentUsd(projectId: string): Promise<number> {
      const { rows } = await db.query(`SELECT coalesce(sum(cost_usd), 0)::float8 AS s FROM cost_ledger WHERE project_id = $1`, [projectId]);
      return rows[0].s as number;
    },
  };
}

export async function costSummary(db: Db, projectId: string) {
  const { rows } = await db.query(
    `SELECT engine, task, count(*)::int AS calls, sum(input_tokens)::int AS input_tokens, sum(output_tokens)::int AS output_tokens,
            sum(cost_usd)::float8 AS cost_usd, sum(latency_ms)::int AS latency_ms, count(*) FILTER (WHERE outcome = 'error')::int AS errors
       FROM cost_ledger WHERE project_id = $1 GROUP BY engine, task ORDER BY min(at)`,
    [projectId],
  );
  return rows as { engine: string; task: string; calls: number; input_tokens: number; output_tokens: number; cost_usd: number; latency_ms: number; errors: number }[];
}
