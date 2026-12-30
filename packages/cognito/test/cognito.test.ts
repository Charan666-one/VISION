import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbMeter, drain, listActive, listRelations, type Db } from "@vision/core";
import { DEFAULT_TIERS, ModelGateway, type Transport } from "@vision/gateway";
import { genesisHandlers } from "@vision/genesis";
import { freshDb } from "../../core/test/helpers";
import { fakeModel } from "../../genesis/test/script";
import { projectAtResearch } from "../../genesis/test/flow";
import { cognitoHandlers, teamJudgement } from "../src";
import { COGNITO_SCRIPT } from "./script";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await freshDb()));
afterAll(async () => close());

const gw = (t: Transport) => new ModelGateway({ tiers: DEFAULT_TIERS, meter: dbMeter(db), budgetUsd: 1, transport: t, sleep: async () => {} });

describe("COGNITO in Research", () => {
  it("records concepts tied to requirements, a glossary, prerequisites with honest gaps, and §7–§8", async () => {
    const { transport, calls } = fakeModel(COGNITO_SCRIPT);
    const g = gw(transport);
    const { projectId, workflow } = await projectAtResearch(db, genesisHandlers(g));
    expect(workflow.state).toBe("Research");
    calls.length = 0;
    await drain(db, "w1", { ...genesisHandlers(g), ...cognitoHandlers(g) });
    expect(calls).toEqual(["concepts", "prerequisites"]);

    const active = await listActive(db, projectId);
    const of = (t: string) => active.filter((e) => e.type === t);
    // The concept no requirement needs is dropped.
    expect(of("Concept").map((c) => c.payload.name)).toEqual(["Spaced repetition", "Constraint-based scheduling"]);
    expect(of("Concept").every((c) => c.status === "proposed" && c.provenance.kind === "inference")).toBe(true);
    const rel = await listRelations(db, projectId);
    const needs = (to: string) => rel.filter((r) => r.link_type === "requires_knowledge" && r.to_key === to).map((r) => r.from_key);
    expect(needs("CPT-001")).toEqual(["FR-001"]);
    expect(needs("CPT-002").length).toBeGreaterThanOrEqual(1);
    // The glossary term that repeats a concept is dropped.
    expect(of("GlossaryTerm").map((t) => t.payload.term)).toEqual(["Revision session"]);

    const prq = of("Prerequisite");
    expect(prq).toHaveLength(2);
    // "yes" without a team member's skill behind it becomes "unknown".
    expect(prq.map((p) => p.payload.team_has_it)).toEqual(["unknown", "unknown"]);
    // A range the model wrote out of order is put in order; it is an estimate.
    expect(prq[1]!.payload.learning_effort).toEqual({ low: 6, likely: 10, high: 20, unit: "hours" });
    expect(prq[1]!.provenance.kind).toBe("estimate");
    expect(prq[0]!.payload.resources).toEqual([]);
    // A prerequisite needed by a concept is linked to that concept's requirements.
    expect(needs(prq[1]!.key)).toEqual(needs("CPT-002"));

    const q = of("OpenQuestion").find((x) => x.payload.raised_by === "COGNITO 1.0" || String(x.payload.question).startsWith("Which of these skills"))!;
    expect(q.payload.question).toContain("Scheduling algorithms");
    expect(q.payload.target_checkpoint).toBe(2);
    expect(q.payload.about).toEqual(prq.map((p) => p.key));

    const nar = of("SectionNarrative").filter((n) => [7, 8].includes(n.payload.section as number));
    expect(nar).toHaveLength(2);
    expect(nar[0]!.payload.text).toContain("CPT-001");
    expect(nar[0]!.payload.mentions).toEqual(["CPT-001", "CPT-002"]);
  });

  it("keeps the team's real skills, and re-running replaces its own earlier output", async () => {
    const script = {
      ...COGNITO_SCRIPT,
      prerequisites: (body: string) => {
        const out = COGNITO_SCRIPT.prerequisites!(body) as { prerequisites: { team_has_it: string; supporting_skill: string | null }[] };
        out.prerequisites[0]!.supporting_skill = "web development";
        return out;
      },
    };
    const { transport } = fakeModel(script);
    const g = gw(transport);
    const { projectId } = await projectAtResearch(db, genesisHandlers(g), { team: [{ name_or_role: "Me", skills: ["Web Development", "Python"] }] });
    const handlers = { ...genesisHandlers(g), ...cognitoHandlers(g) };
    await drain(db, "w1", handlers);
    let prq = (await listActive(db, projectId)).filter((e) => e.type === "Prerequisite");
    expect(prq.map((p) => p.payload.team_has_it)).toEqual(["yes", "unknown"]);

    // Run the task again, as a retry would.
    await db.query(`UPDATE jobs SET status = 'queued', attempts = 0 WHERE project_id = $1 AND task = 'concepts_and_prerequisites'`, [projectId]);
    await drain(db, "w2", handlers);
    const active = await listActive(db, projectId);
    prq = active.filter((e) => e.type === "Prerequisite");
    expect(prq).toHaveLength(2);
    expect(active.filter((e) => e.type === "Concept")).toHaveLength(2);
    expect(active.filter((e) => e.type === "SectionNarrative" && e.payload.section === 7)).toHaveLength(1);
  });

  it("judges team skills only from listed skills", () => {
    expect(teamJudgement("yes", "Python", ["python"])).toBe("yes");
    expect(teamJudgement("partly", "SQL", ["python"])).toBe("unknown");
    expect(teamJudgement("no", null, [])).toBe("unknown");
  });
});
