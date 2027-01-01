import { EXIT_GATES, loadModelView, runGates, type Db, type Tx } from "@vision/core";
import type { BlueprintInput } from "../document";

/** Reads one model version and the facts about how it was made (the assembler's whole input). */
export async function loadBlueprintInput(q: Db | Tx, projectId: string, opts: { now: Date; renderNumber: number }): Promise<BlueprintInput> {
  const m = await loadModelView(q, projectId);
  const { rows: [project] } = await q.query<{ title: string; owner: string; version: number }>(
    `SELECT p.title, u.display_name AS owner, p.current_version AS version FROM projects p JOIN users u ON u.id = p.owner_id WHERE p.id = $1`,
    [projectId],
  );
  if (!project) throw new Error(`project ${projectId} not found`);
  const { rows: decisions } = await q.query<{ checkpoint: string; decision: string; decided_at: Date; differs: boolean; project_version: number }>(
    `SELECT checkpoint, decision, decided_at, differs_from_recommendation AS differs, project_version FROM checkpoint_decisions WHERE project_id = $1 ORDER BY decided_at, id`,
    [projectId],
  );
  const { rows: use } = await q.query<{ engine: string; tier: string; model_id: string; prompt_version: string; calls: number }>(
    `SELECT engine, tier, model_id, prompt_version, count(*)::int AS calls FROM cost_ledger WHERE project_id = $1 AND outcome = 'ok'
     GROUP BY engine, tier, model_id, prompt_version ORDER BY min(at)`,
    [projectId],
  );
  const results = runGates(m, EXIT_GATES.Finalize!);
  const has = (sev: string) => results.filter((r) => r.violations.some((v) => v.severity === sev)).map((r) => r.gate);
  const failed = has("blocking");
  const acknowledged = has("acknowledgeable").filter((g) => !failed.includes(g));
  return {
    project,
    entities: m.entities.map((e) => ({ key: e.key, type: e.type, status: e.status, payload: e.payload, provenance: e.provenance as never, confidence: e.confidence as never, produced_by: e.produced_by as never })),
    relations: m.relations.map((r) => ({ link_type: r.link_type, from_key: r.from_key, to_key: r.to_key })),
    decisions: decisions.map((d) => ({ checkpoint: d.checkpoint, decision: d.decision, decidedAt: d.decided_at.toISOString(), differs: d.differs, projectVersion: d.project_version })),
    modelUse: use.map((u) => ({ engine: u.engine, tier: u.tier, modelId: u.model_id, promptVersion: u.prompt_version, calls: u.calls })),
    gates: { passed: results.filter((r) => r.implemented && !r.violations.length).map((r) => r.gate), acknowledged, failed },
    generatedAt: opts.now.toISOString(),
    renderNumber: opts.renderNumber,
  };
}
