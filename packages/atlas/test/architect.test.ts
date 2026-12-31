import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbMeter, decide, drain, getWorkflow, listActive, listRelations, type Db } from "@vision/core";
import { DEFAULT_TIERS, ModelGateway, type Transport } from "@vision/gateway";
import { genesisHandlers } from "@vision/genesis";
import { cognitoHandlers } from "@vision/cognito";
import { oracleHandlers } from "@vision/oracle";
import { veritasHandlers } from "@vision/veritas";
import { quantumHandlers, recommend, weightsFrom } from "@vision/quantum";
import { CYCLE, findCycles, nexusHandlers } from "@vision/nexus";
import { freshDb } from "../../core/test/helpers";
import { fakeModel } from "../../genesis/test/script";
import { projectAtResearch } from "../../genesis/test/flow";
import { COGNITO_SCRIPT } from "../../cognito/test/script";
import { ORACLE_SCRIPT } from "../../oracle/test/script";
import { VALIDATE_SCRIPT } from "../../veritas/test/script";
import { fakeWeb } from "../../research/test/fixtures";
import { atlasHandlers } from "../src";
import { ARCHITECT_SCRIPT } from "./script";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await freshDb()));
afterAll(async () => close());

const TODAY = new Date("2027-01-04T10:00:00Z");
const ACTOR = { prompt_version: null, model_id: null, actor: "test" } as never;

async function runToCp3() {
  const { transport, calls } = fakeModel({ ...COGNITO_SCRIPT, ...ORACLE_SCRIPT, ...VALIDATE_SCRIPT, ...ARCHITECT_SCRIPT });
  const g = new ModelGateway({ tiers: DEFAULT_TIERS, meter: dbMeter(db), budgetUsd: 1, transport: transport as Transport, sleep: async () => {} });
  const today = () => TODAY;
  const handlers = { ...genesisHandlers(g), ...cognitoHandlers(g), ...oracleHandlers(g, { fetcher: fakeWeb().fetcher }), ...veritasHandlers(g, { today }), ...quantumHandlers(g, { today }), ...atlasHandlers(g), ...nexusHandlers(g) };
  const { projectId } = await projectAtResearch(db, genesisHandlers(g), { context: { deadline: "2027-03-01", hours_per_week: { low: 10, likely: 10, high: 10, unit: "hours/week" } } as never });
  await drain(db, "w1", handlers);
  expect((await getWorkflow(db, projectId))!.state).toBe("CP2");
  const estimateBefore = (await listActive(db, projectId)).find((e) => e.type === "Estimate")!;
  calls.length = 0;
  // Proceed although the verdict recommends changes: the user's call, recorded as differing.
  await decide(db, projectId, "CP2", { decision: "proceed", actor: ACTOR, recommendation: "accept_changes" });
  await drain(db, "w1", handlers);
  const active = await listActive(db, projectId);
  const rels = (await listRelations(db, projectId)).filter((r) => r.removed_version === null);
  const of = (t: string) => active.filter((e) => e.type === t);
  const links = (t: string) => rels.filter((r) => r.link_type === t);
  return { projectId, calls, active, of, links, estimateBefore };
}

describe("Architect and MapAndQuantify: ATLAS, NEXUS and QUANTUM", () => {
  it("designs the architecture, maps relations, scores the decisions and stops at Checkpoint 3", async () => {
    const { projectId, calls, of, links, estimateBefore } = await runToCp3();
    expect(calls).toEqual([
      "atlas_decompose", "atlas_assign", "atlas_interfaces", "atlas_data", "atlas_tech", "atlas_infra", "atlas_narratives_a", "atlas_narratives_b",
      "nexus_relations", "nexus_narratives", "quantum_estimates", "quantum_scores", "quantum_narrative",
    ]);
    const w = (await getWorkflow(db, projectId))!;
    expect([w.state, w.status]).toEqual(["CP3", "waiting"]);

    // Components: the one serving no requirement is left out; the external one has no responsibilities.
    const cmp = of("Component");
    expect(cmp.map((c) => c.payload.name)).toEqual(["Planner web app", "Planning service", "Email provider"]);
    const external = cmp.find((c) => c.payload.is_external)!;
    expect(of("Responsibility").filter((r) => r.payload.component === external.key)).toHaveLength(0);
    // G1: every must and should requirement is implemented (one of them by the follow-up call).
    const implemented = new Set(links("implements").map((r) => r.to_key));
    for (const fr of of("FunctionalRequirement").filter((f) => f.payload.priority === "must" || f.payload.priority === "should")) expect(implemented.has(fr.key)).toBe(true);
    expect(links("implements").some((r) => r.to_key === "FR-999")).toBe(false);
    // G22: every conceptual block is refined into a component.
    for (const b of of("ConceptualBlock")) expect(links("refined_into").some((r) => r.from_key === b.key)).toBe(true);

    // Interfaces: unknown providers and consumers are dropped; component consumers get consumes_interface links.
    const ifc = of("Interface");
    expect(ifc.map((i) => i.payload.name)).toEqual(["Planner screens", "Plan service", "Reminders"]);
    expect((ifc[0]!.payload.consumers as string[]).every((k) => k.startsWith("PER-"))).toBe(true);
    expect(links("consumes_interface").map((r) => [r.from_key, r.to_key])).toContainEqual([cmp[0]!.key, ifc[1]!.key]);

    // Data: nested association references resolve; unknown targets are dropped; stores link to their users.
    const den = of("DataEntity");
    expect(den[0]!.payload.associations).toEqual([{ target: den[1]!.key, cardinality: "one_to_many", description: "An exam covers topics." }]);
    expect(links("ref:associations.target").map((r) => [r.from_key, r.to_key])).toEqual([[den[0]!.key, den[1]!.key]]);
    const dst = of("DataStore")[0]!;
    expect(dst.payload.holds).toEqual(den.map((d) => d.key));
    expect(links("reads_writes").map((r) => [r.from_key, r.to_key])).toEqual([[cmp[1]!.key, dst.key]]);

    // Decisions: an option named twice is one TechnologyOption; a single option says why; no recommendation from ATLAS.
    const tec = of("TechnologyOption");
    expect(tec.filter((t) => t.payload.name === "PostgreSQL")).toHaveLength(1);
    const dec = of("Decision");
    expect(dec).toHaveLength(3);
    expect(dec[2]!.payload.options).toHaveLength(1);
    expect(links("constrained_by").filter((r) => r.from_key.startsWith("DEC-"))).toHaveLength(1);
    expect(dec[0]!.provenance.kind).toBe("evidence");
    expect(tec.find((t) => t.payload.name === "Mobile app with a backend")!.payload.category).toBe("other");

    // QUANTUM: weights from importance (sum 1), scores, and the recommendation computed in code.
    for (const d of dec) {
      const ws = of("Criterion").filter((c) => c.payload.decision === d.key).map((c) => c.payload.weight as number);
      expect(ws.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
      expect(d.payload.recommended).toBe((d.payload.options as string[])[0]);
      expect(d.payload.status).toBe("recommended");
      expect(d.payload.chosen).toBeNull();
    }
    expect(of("Score").length).toBe(dec.reduce((n, d) => n + (d.payload.options as string[]).length * of("Criterion").filter((c) => c.payload.decision === d.key).length, 0));

    // Infrastructure and hosting.
    const inf = of("InfrastructureElement")[0]!;
    expect(links("hosted_on").filter((r) => r.to_key === inf.key).map((r) => r.from_key).sort()).toEqual([cmp[0]!.key, cmp[1]!.key, dst.key].sort());

    // NEXUS: self and duplicate dependencies dropped; the runtime cycle raised as a question for Checkpoint 3.
    expect(of("Dependency")).toHaveLength(3);
    expect(of("DataFlow")).toHaveLength(2);
    expect(of("DataFlow").filter((f) => f.payload.sensitive)).toHaveLength(1);
    const cyc = of("OpenQuestion").filter((q) => String(q.payload.question).startsWith(CYCLE));
    expect(cyc).toHaveLength(1);
    expect(cyc[0]!.payload).toMatchObject({ target_checkpoint: 3, route: "checkpoint" });

    // QUANTUM estimates: ranges sorted; per-part estimates; the project effort roll-up updates the Validate estimate in place.
    const est = of("Estimate");
    const first = est.find((e) => e.payload.subject === cmp[0]!.key)!;
    expect(first.payload.range).toMatchObject({ low: 40, likely: 60, high: 90 });
    expect(est.find((e) => e.payload.subject === cmp[2]!.key)).toBeUndefined();
    expect(est.find((e) => e.payload.subject === inf.key)!.payload).toMatchObject({ quantity: "monthly_cost", range: { low: 0, likely: 5, high: 20, unit: "USD/month" } });
    const ctxEffort = est.find((e) => e.key === estimateBefore.key)!;
    expect(ctxEffort.version).toBeGreaterThan(estimateBefore.version);
    expect(ctxEffort.payload.notes).toMatch(/Roll-up of 2 component estimates: build 70–110–180 h/);
    for (const e of est) expect(e.provenance.assumption_refs.length).toBeGreaterThan(0);

    // Narratives 13–22 are written by their owners.
    const sections = of("SectionNarrative").map((n) => n.payload.section as number);
    for (const s of [13, 14, 15, 16, 17, 18, 19, 20, 21, 22]) expect(sections).toContain(s);
    for (const n of of("SectionNarrative")) expect(n.payload.mentions as string[]).not.toContain("CMP-999");
  });

  it("deterministic rules: cycles, weights and recommendations", () => {
    expect(findCycles([{ from: "A", to: "B" }, { from: "B", to: "C" }, { from: "C", to: "A" }, { from: "C", to: "D" }])).toEqual([["A", "B", "C"]]);
    expect(findCycles([{ from: "A", to: "B" }, { from: "B", to: "C" }])).toEqual([]);
    expect(weightsFrom([4, 2])).toEqual([0.667, 0.333]);
    expect(weightsFrom([1, 1, 1]).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    const w = new Map([["C1", 0.5], ["C2", 0.5]]);
    expect(recommend(["T1", "T2"], w, new Map([["T1|C1", 8], ["T1|C2", 6], ["T2|C1", 7], ["T2|C2", 7]]))).toMatchObject({ recommended: "T1", tie: ["T1", "T2"] });
    expect(recommend(["T1", "T2"], w, new Map([["T1|C1", 9], ["T2|C1", 7], ["T2|C2", 7]]))).toMatchObject({ recommended: "T2", totals: [{ option: "T1", total: 4.5, missing: 1 }, { option: "T2", total: 7, missing: 0 }] });
  });
});
