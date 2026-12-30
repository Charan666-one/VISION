import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { availableHours, pert } from "@vision/engine-kit";
import { dbMeter, drain, getWorkflow, listActive, listRelations, type Db } from "@vision/core";
import { DEFAULT_TIERS, ModelGateway, type Transport } from "@vision/gateway";
import { genesisHandlers } from "@vision/genesis";
import { cognitoHandlers } from "@vision/cognito";
import { oracleHandlers } from "@vision/oracle";
import { quantumHandlers, learningHours } from "@vision/quantum";
import { freshDb } from "../../core/test/helpers";
import { fakeModel } from "../../genesis/test/script";
import { projectAtResearch } from "../../genesis/test/flow";
import { COGNITO_SCRIPT } from "../../cognito/test/script";
import { ORACLE_SCRIPT } from "../../oracle/test/script";
import { fakeWeb } from "../../research/test/fixtures";
import { riskCategory, timeFloor, veritasHandlers, verdictOptions, UNSUPPORTED } from "../src";
import { VALIDATE_SCRIPT } from "./script";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await freshDb()));
afterAll(async () => close());

const TODAY = new Date("2027-01-04T10:00:00Z");
const gw = (t: Transport) => new ModelGateway({ tiers: DEFAULT_TIERS, meter: dbMeter(db), budgetUsd: 1, transport: t, sleep: async () => {} });

async function runToCp2(context: Record<string, unknown>) {
  const { transport, calls } = fakeModel({ ...COGNITO_SCRIPT, ...ORACLE_SCRIPT, ...VALIDATE_SCRIPT });
  const g = gw(transport);
  const { projectId } = await projectAtResearch(db, genesisHandlers(g), { context });
  calls.length = 0;
  const today = () => TODAY;
  await drain(db, "w1", { ...genesisHandlers(g), ...cognitoHandlers(g), ...oracleHandlers(g, { fetcher: fakeWeb().fetcher }), ...veritasHandlers(g, { today }), ...quantumHandlers(g, { today }) });
  const active = await listActive(db, projectId);
  return { projectId, calls, active, of: (t: string) => active.filter((e) => e.type === t) };
}

describe("Validate: VERITAS and QUANTUM", () => {
  it("runs the four steps, applies the rules in code and stops at Checkpoint 2", async () => {
    // 10 hours a week until 2027-03-01 (8 weeks): 80 hours available, likely 80.
    const { projectId, calls, of } = await runToCp2({ deadline: "2027-03-01", hours_per_week: { low: 10, likely: 10, high: 10, unit: "hours/week" } });
    expect(calls.filter((c) => /^(veritas|quantum)_/.test(c))).toEqual(["veritas_check_claims", "veritas_pass1a", "veritas_pass1b", "quantum_validate", "veritas_verdict", "veritas_narratives"]);
    const w = (await getWorkflow(db, projectId))!;
    expect([w.state, w.status]).toEqual(["CP2", "waiting"]);

    // check_claims: an unsupported claim becomes a question for Checkpoint 2, about that claim.
    const oq = of("OpenQuestion").filter((q) => String(q.payload.question).startsWith(UNSUPPORTED));
    expect(oq).toHaveLength(1);
    expect(oq[0]!.payload).toMatchObject({ target_checkpoint: 2, severity: "affects_verdict" });

    // Assumptions: VERITAS fills status and note on the existing one; unknown keys are ignored.
    const asm = of("Assumption").find((a) => a.payload.status === "validated")!;
    expect(asm.payload.validation_note).toMatch(/Supported by EXC-/);

    // Findings: one per dimension; the missing dimension is recorded as not assessed; the time finding is code-floored.
    const fea = of("FeasibilityFinding");
    expect(new Set(fea.map((f) => f.payload.dimension))).toEqual(new Set(["technical", "data", "skill", "cost", "legal_ethical", "time"]));
    expect(fea.find((f) => f.payload.dimension === "legal_ethical")!.payload).toMatchObject({ effect: "concern" });
    expect(fea.find((f) => f.payload.dimension === "legal_ethical")!.payload.finding).toMatch(/Not assessed/);
    const tech = fea.find((f) => f.payload.dimension === "technical")!;
    expect(tech.provenance.kind).toBe("evidence");
    expect(tech.provenance.excerpt_refs.every((k) => k.startsWith("EXC-") && k !== "EXC-999")).toBe(true);
    // Effort 80–120–200 (sorted) + learning; expected well above 80 available → at least a concern.
    expect(fea.find((f) => f.payload.dimension === "time")!.payload.effect).not.toBe("supports");

    // Differentiation must name an existing solution.
    expect(of("DifferentiationPoint")).toHaveLength(1);

    // QUANTUM: sorted range, assumptions referenced, CORE-derived risk scores.
    const est = of("Estimate")[0]!;
    const range = est.payload.range as { low: number; likely: number; high: number };
    expect(range.low).toBeLessThanOrEqual(range.likely);
    expect(range.likely).toBeLessThanOrEqual(range.high);
    expect(range.low).toBeGreaterThanOrEqual(80);
    expect(est.provenance.assumption_refs).toHaveLength(2);
    expect(String(est.payload.notes)).toMatch(/Available: 80–80 h over 8 weeks/);
    expect(of("Risk").map((r) => r.payload.score).sort()).toEqual([16, 6]);
    const rels = await listRelations(db, projectId);
    expect(rels.some((r) => r.link_type === "affects" && r.to_key === asm.key)).toBe(true);

    // The skill blocker rules out "proceed", although the model asked for it.
    const vrd = of("FeasibilityVerdict");
    expect(vrd).toHaveLength(1);
    expect(vrd[0]!.payload.verdict).toBe("proceed_with_changes");
    expect(vrd[0]!.payload.required_changes).toEqual(["Learn the scheduling basics before building."]);
    expect(vrd[0]!.provenance.basis_note).not.toMatch(/NOPE/);

    // Sections 10–12, with mentions that resolve.
    const nar = of("SectionNarrative").filter((n) => (n.payload.section as number) >= 10);
    expect(nar.map((n) => n.payload.section).sort()).toEqual([10, 11, 12]);
    expect(nar.every((n) => (n.payload.mentions as string[]).every((m) => m.startsWith("VRD-")))).toBe(true);
  });

  it("without a deadline the time cannot be judged, and says so", async () => {
    const { of } = await runToCp2({});
    const time = of("FeasibilityFinding").find((f) => f.payload.dimension === "time")!;
    expect(time.confidence.level).toBe("low");
    expect(String(of("Estimate")[0]!.payload.notes)).toMatch(/Available hours unknown/);
  });

  it("deterministic rules", () => {
    expect(riskCategory("Legal & ethical")).toBe("legal_ethical");
    expect(riskCategory("Privacy")).toBe("legal_ethical");
    expect(riskCategory("time")).toBe("schedule");
    expect(riskCategory("usability")).toBe("other");
    expect(riskCategory("Technical")).toBe("technical");
    expect(verdictOptions(["supports", "concern"])).toEqual(["proceed", "proceed_with_changes", "reconsider"]);
    expect(verdictOptions(["supports", "blocker"])).toEqual(["proceed_with_changes", "reconsider"]);
    const cap = { low: 80, likely: 100, high: 120 };
    expect(timeFloor({ low: 130, likely: 150, high: 200 }, cap)).toBe("blocker");
    expect(timeFloor({ low: 60, likely: 110, high: 150 }, cap)).toBe("concern");
    expect(timeFloor({ low: 40, likely: 60, high: 90 }, cap)).toBe("supports");
    expect(timeFloor(null, cap)).toBeNull();
    expect(pert({ low: 60, likely: 90, high: 180 })).toBe(100);
    expect(availableHours({ deadline: "2027-02-01", team_size: 2, hours_per_week: { low: 5, likely: 8, high: 10 } }, TODAY)).toEqual({ low: 40, likely: 64, high: 80, weeks: 4 });
    expect(availableHours({ deadline: null, team_size: 1, hours_per_week: { low: 5, likely: 8, high: 10 } }, TODAY)).toBeNull();
    const prq = (team_has_it: string, unit = "hours") => ({ key: `PRQ-00${team_has_it.length}`, payload: { team_has_it, learning_effort: { low: 10, likely: 20, high: 40, unit } } }) as never;
    expect(learningHours([prq("yes"), prq("no"), prq("partly", "days")]).range).toEqual({ low: 10 + 40, likely: 20 + 80, high: 40 + 160 });
  });
});
