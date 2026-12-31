import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbMeter, decide, drain, getWorkflow, listActive, listRelations, type Db } from "@vision/core";
import { DEFAULT_TIERS, ModelGateway, type Transport } from "@vision/gateway";
import { buildSlice } from "@vision/engine-kit";
import { genesisHandlers } from "@vision/genesis";
import { cognitoHandlers } from "@vision/cognito";
import { oracleHandlers } from "@vision/oracle";
import { veritasHandlers } from "@vision/veritas";
import { quantumHandlers, recommend } from "@vision/quantum";
import { nexusHandlers } from "@vision/nexus";
import { atlasHandlers } from "@vision/atlas";
import { freshDb } from "../../core/test/helpers";
import { fakeModel } from "../../genesis/test/script";
import { projectAtResearch } from "../../genesis/test/flow";
import { COGNITO_SCRIPT } from "../../cognito/test/script";
import { ORACLE_SCRIPT } from "../../oracle/test/script";
import { VALIDATE_SCRIPT } from "../../veritas/test/script";
import { ARCHITECT_SCRIPT } from "../../atlas/test/script";
import { fakeWeb } from "../../research/test/fixtures";
import { capacityLine, evolveHandlers } from "../src";
import { EVOLVE_SCRIPT } from "./script";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await freshDb()));
afterAll(async () => close());

const TODAY = new Date("2027-01-04T10:00:00Z");
const ACTOR = { prompt_version: null, model_id: null, actor: "test" } as never;

describe("Evolve: EVOLVE and CORE's impact reports", () => {
  it("proposes an alternative and enhancements, computes their impact and stops at Checkpoint 4", async () => {
    const { transport, calls } = fakeModel({ ...COGNITO_SCRIPT, ...ORACLE_SCRIPT, ...VALIDATE_SCRIPT, ...ARCHITECT_SCRIPT, ...EVOLVE_SCRIPT });
    const g = new ModelGateway({ tiers: DEFAULT_TIERS, meter: dbMeter(db), budgetUsd: 1, transport: transport as Transport, sleep: async () => {} });
    const today = () => TODAY;
    const handlers = { ...genesisHandlers(g), ...cognitoHandlers(g), ...oracleHandlers(g, { fetcher: fakeWeb().fetcher }), ...veritasHandlers(g, { today }), ...quantumHandlers(g, { today }),
      ...atlasHandlers(g), ...nexusHandlers(g), ...evolveHandlers(g, { today }) };
    const { projectId } = await projectAtResearch(db, genesisHandlers(g), { context: { deadline: "2027-03-01", hours_per_week: { low: 10, likely: 10, high: 10, unit: "hours/week" } } as never });
    await drain(db, "w1", handlers);
    await decide(db, projectId, "CP2", { decision: "proceed", actor: ACTOR, recommendation: "accept_changes" });
    await drain(db, "w1", handlers);
    expect((await getWorkflow(db, projectId))!.state).toBe("CP3");
    calls.length = 0;
    await decide(db, projectId, "CP3", { decision: "decide", actor: ACTOR, recommendation: "decide" });
    await drain(db, "w1", handlers);

    expect(calls.sort()).toEqual(["evolve_enhancements", "evolve_summaries", "evolve_variant"]);
    const w = (await getWorkflow(db, projectId))!;
    expect([w.state, w.status]).toEqual(["CP4", "waiting"]);
    const active = await listActive(db, projectId);
    const of = (t: string) => active.filter((e) => e.type === t);
    const byKey = new Map(active.map((e) => [e.key, e]));

    // The variant: only valid changes are kept, one different option per decision, and nothing on main changed.
    const [variant] = of("ArchitectureVariant");
    const changes = variant!.payload.changes as Record<string, unknown>[];
    expect(changes.map((c) => c.kind)).toEqual(["choose", "remove", "add"]);
    const choose = changes[0]!;
    const dec = byKey.get(String(choose.decision))!;
    expect(choose.option).not.toBe(dec.payload.recommended);
    expect(dec.payload.options).toContain(choose.option);
    expect(changes[2]!.effort_hours).toEqual({ low: 60, likely: 80, high: 120, unit: "hours" });
    expect(variant!.payload).toMatchObject({ decision_state: "proposed", draft_branch: "variant/mobile-first-with-an-embedded-database" });
    expect(dec.payload.chosen ?? null).toBeNull();
    const removed = String(changes[1]!.component);
    expect(byKey.get(removed)!.status).not.toBe("rejected");

    // Enhancements: duplicate dropped, unknown keys dropped, scopes mapped (and demoted when over capacity).
    const enh = of("Enhancement");
    expect(enh.map((e) => e.payload.title)).toEqual(["Exam countdown", "Shared study groups"]);
    expect(enh[0]!.payload.touches).toEqual([removed]);
    const over = capacityLine(await buildSlice(db, projectId, ["ProjectContext", "Estimate"]), TODAY).over;
    expect(enh.map((e) => e.payload.scope)).toEqual([over ? "stretch" : "must_for_deadline", "future_work"]);

    // Impact reports: one per proposal, computed by CORE.
    const imr = of("ImpactReport");
    expect(imr.map((r) => r.payload.subject).sort()).toEqual([variant!.key, ...enh.map((e) => e.key)].sort());
    expect(imr.every((r) => r.creator === "CORE")).toBe(true);
    const vi = imr.find((r) => r.payload.subject === variant!.key)!.payload;
    expect(vi.affected).toEqual(expect.arrayContaining([dec.key, removed]));
    const est = active.find((e) => e.type === "Estimate" && e.payload.subject === removed && e.payload.quantity === "effort_hours")!.payload.range as { low: number; likely: number; high: number };
    expect(vi.effort_delta).toEqual({ low: 60 - est.high, likely: 80 - est.likely, high: 120 - est.low, unit: "hours" });
    const weights = new Map(of("Criterion").filter((c) => c.payload.decision === dec.key).map((c) => [c.key, c.payload.weight as number]));
    const scores = new Map(of("Score").filter((s) => s.payload.decision === dec.key).map((s) => [`${s.payload.option}|${s.payload.criterion}`, s.payload.value as number]));
    const totals = recommend(dec.payload.options as string[], weights, scores).totals;
    expect(vi.score_changes).toEqual([{ decision: dec.key, from: dec.payload.recommended, to: choose.option,
      from_total: totals.find((t) => t.option === dec.payload.recommended)!.total, to_total: totals.find((t) => t.option === choose.option)!.total }]);
    expect(vi.cost_delta ?? null).toBeNull();
    expect(String(vi.basis_note)).toContain("Monthly cost changes are not computed");
    // Risks: linked ones, schedule risks when effort moves, skill and technical risks when technology choices change.
    const rels = (await listRelations(db, projectId)).filter((r) => r.removed_version === null);
    const linked = rels.filter((r) => r.link_type === "affects" && (vi.affected as string[]).includes(r.to_key)).map((r) => r.from_key);
    const byCategory = of("Risk").filter((r) => ["schedule", "skill", "technical"].includes(String(r.payload.category))).map((r) => r.key);
    const expected = [...new Set([...linked, ...byCategory])].sort();
    expect(expected.length).toBeGreaterThan(0);
    expect((vi.risk_changes as { risk: string }[]).map((c) => c.risk).sort()).toEqual(expected);
    expect(vi.affected).toEqual(expect.arrayContaining(expected));
    const ei = imr.find((r) => r.payload.subject === enh[1]!.key)!.payload;
    expect(ei.effort_delta).toEqual({ low: 60, likely: 90, high: 150, unit: "hours" });
    // 90 h likely is more than the Planning service it touches was estimated at: flagged for the user.
    expect(String(ei.basis_note)).toContain("treat it with caution");
    expect(String(imr.find((r) => r.payload.subject === enh[0]!.key)!.payload.basis_note)).not.toContain("caution");

    // Summaries written by EVOLVE into CORE's reports; sections 24 and 25.
    expect(imr.every((r) => String(r.payload.summary).startsWith("What "))).toBe(true);
    expect(of("SectionNarrative").map((n) => n.payload.section)).toEqual(expect.arrayContaining([24, 25]));
  });
});
