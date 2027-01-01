import { auditHandlers, dbMeter, decide, drain, getWorkflow, type Db, type HandlerRegistry } from "@vision/core";
import { DEFAULT_TIERS, ModelGateway, type Transport } from "@vision/gateway";
import { genesisHandlers } from "@vision/genesis";
import { cognitoHandlers } from "@vision/cognito";
import { oracleHandlers } from "@vision/oracle";
import { veritasHandlers } from "@vision/veritas";
import { quantumHandlers } from "@vision/quantum";
import { atlasHandlers } from "@vision/atlas";
import { nexusHandlers } from "@vision/nexus";
import { evolveHandlers } from "@vision/evolve";
import { fakeModel } from "../../genesis/test/script";
import { projectAtResearch } from "../../genesis/test/flow";
import { COGNITO_SCRIPT } from "../../cognito/test/script";
import { ORACLE_SCRIPT } from "../../oracle/test/script";
import { VALIDATE_SCRIPT } from "../../veritas/test/script";
import { ARCHITECT_SCRIPT } from "../../atlas/test/script";
import { EVOLVE_SCRIPT } from "../../evolve/test/script";
import { FINALIZE_SCRIPT } from "../../nexus/test/script";
import { fakeWeb } from "../../research/test/fixtures";

export const TODAY = new Date("2027-01-04T10:00:00Z");
const ACTOR = { prompt_version: null, model_id: null, actor: "test" } as never;

/** A project taken through every stage with the scripted model, stopped at Render (HOLO's job queued). */
export async function projectAtRender(db: Db): Promise<{ projectId: string; handlers: HandlerRegistry }> {
  const { transport } = fakeModel({ ...COGNITO_SCRIPT, ...ORACLE_SCRIPT, ...VALIDATE_SCRIPT, ...ARCHITECT_SCRIPT, ...EVOLVE_SCRIPT, ...FINALIZE_SCRIPT });
  const g = new ModelGateway({ tiers: DEFAULT_TIERS, meter: dbMeter(db), budgetUsd: 1, transport: transport as Transport, sleep: async () => {} });
  const today = () => TODAY;
  const handlers = { ...genesisHandlers(g), ...cognitoHandlers(g), ...oracleHandlers(g, { fetcher: fakeWeb().fetcher }), ...veritasHandlers(g, { today }), ...quantumHandlers(g, { today }),
    ...atlasHandlers(g), ...nexusHandlers(g, { today }), ...evolveHandlers(g, { today }), ...auditHandlers() };
  const { projectId } = await projectAtResearch(db, genesisHandlers(g), { context: { deadline: "2027-03-01", hours_per_week: { low: 10, likely: 10, high: 10, unit: "hours/week" } } as never });
  await drain(db, "w1", handlers);
  await decide(db, projectId, "CP2", { decision: "proceed", actor: ACTOR, recommendation: "accept_changes" });
  await drain(db, "w1", handlers);
  await decide(db, projectId, "CP3", { decision: "decide", actor: ACTOR, recommendation: "decide" });
  await drain(db, "w1", handlers);
  await decide(db, projectId, "CP4", { decision: "done", actor: ACTOR, recommendation: "done" });
  await drain(db, "w1", handlers);
  const w = await getWorkflow(db, projectId);
  if (w?.state !== "Render") throw new Error(`expected Render, got ${w?.state} (${w?.status_reason})`);
  return { projectId, handlers };
}
