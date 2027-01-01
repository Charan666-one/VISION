import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXIT_GATES, auditHandlers, dbMeter, decide, drain, getWorkflow, listActive, listRelations, loadModelView, runGates, section28, type Db, type ModelView, type StoredEntity } from "@vision/core";
import { DEFAULT_TIERS, ModelGateway, type Transport } from "@vision/gateway";
import { genesisHandlers } from "@vision/genesis";
import { cognitoHandlers, LEARNING_NOT_ESTIMATED } from "@vision/cognito";
import { oracleHandlers } from "@vision/oracle";
import { veritasHandlers } from "@vision/veritas";
import { quantumHandlers } from "@vision/quantum";
import { atlasHandlers } from "@vision/atlas";
import { evolveHandlers } from "@vision/evolve";
import { freshDb } from "../../core/test/helpers";
import { fakeModel } from "../../genesis/test/script";
import { projectAtResearch } from "../../genesis/test/flow";
import { COGNITO_SCRIPT } from "../../cognito/test/script";
import { ORACLE_SCRIPT } from "../../oracle/test/script";
import { VALIDATE_SCRIPT } from "../../veritas/test/script";
import { ARCHITECT_SCRIPT } from "../../atlas/test/script";
import { EVOLVE_SCRIPT } from "../../evolve/test/script";
import { fakeWeb } from "../../research/test/fixtures";
import { OVERRUN, nexusHandlers, planRoadmap, schedule } from "../src";
import { FINALIZE_SCRIPT } from "./script";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await freshDb()));
afterAll(async () => close());

const TODAY = new Date("2027-01-04T10:00:00Z");
const ACTOR = { prompt_version: null, model_id: null, actor: "test" } as never;

describe("NEXUS's roadmap planner (deterministic)", () => {
  const components = ["CMP-001", "CMP-002", "CMP-003", "CMP-004"].map((key) => ({ key, name: key }));
  it("covers every component, keeps cycles together and builds what is needed first", () => {
    const plan = planRoadmap({
      milestones: [{ name: "M1", goal: "g", demonstrable: false }, { name: "M2", goal: "g", demonstrable: true }, { name: "M3", goal: "g", demonstrable: true }],
      workPackages: [
        { name: "A", description: "d", milestone: 1, covers: ["CMP-001"], after: [] },
        { name: "B", description: "d", milestone: 3, covers: ["CMP-002"], after: [] },
        { name: "C", description: "d", milestone: 2, covers: ["CMP-003"], after: ["A"] },
      ],
      components,
      // CMP-001 needs CMP-002 (built later by the model's plan); CMP-003 and CMP-004 need each other.
      hard: [{ from: "CMP-001", to: "CMP-002" }, { from: "CMP-003", to: "CMP-004" }, { from: "CMP-004", to: "CMP-003" }],
    });
    const of = (k: string) => plan.packages.find((w) => w.covers.includes(k))!;
    expect(plan.milestones[0]!.demonstrable).toBe(true);
    expect(of("CMP-002").milestone).toBe(of("CMP-001").milestone);
    expect(of("CMP-003")).toBe(of("CMP-004"));
    // B (CMP-002) must come before A (CMP-001) in the build order.
    expect(plan.order.indexOf(plan.packages.indexOf(of("CMP-002")))).toBeLessThan(plan.order.indexOf(plan.packages.indexOf(of("CMP-001"))));
    expect(plan.fixes.join(" ")).toContain("moved");
    // `after` follows the hard dependency (B before A) and the model's order (A before C).
    expect(of("CMP-001").after).toContain(plan.packages.indexOf(of("CMP-002")));
    expect(of("CMP-003").after).toContain(plan.packages.indexOf(of("CMP-001")));
    // M3 is left empty by the move and dropped.
    expect(plan.milestones.map((m) => m.name)).toEqual(["M1", "M2"]);
  });

  it("states the deadline fit from the estimates, never squeezing them", () => {
    const plan = planRoadmap({ milestones: [{ name: "M1", goal: "g", demonstrable: true }], workPackages: [{ name: "A", description: "d", milestone: 1, covers: ["CMP-001"], after: [] }], components: components.slice(0, 1), hard: [] });
    const base = { componentHours: new Map([["CMP-001", { low: 40, likely: 60, high: 100 }]]), hoursPerWeek: { low: 10, likely: 10, high: 10 }, teamSize: 1, today: TODAY };
    const fits = schedule(plan, { ...base, projectEffort: { low: 50, likely: 80, high: 120 }, deadline: "2027-03-15" });
    expect(fits.learning).toBe(20);
    expect(fits.dates).toEqual(["2027-03-01"]);
    expect(fits.fit).toMatch(/^Fits with 2 weeks of slack .*At the high estimate it would exceed the deadline by 2 weeks\.$/);
    const over = schedule(plan, { ...base, projectEffort: { low: 50, likely: 80, high: 120 }, deadline: "2027-01-25" });
    expect(over.exceeds).toEqual({ low: 2, high: 9 });
    expect(over.fit).toMatch(/^Exceeds the deadline by 2–9 weeks .*; see §28\.$/);
    expect(schedule(plan, { ...base, projectEffort: null, deadline: null }).fit).toContain("No deadline");
  });
});

describe("gate G5", () => {
  const e = (key: string, type: string, payload: Record<string, unknown>) => ({ key, type, payload }) as unknown as StoredEntity;
  const view = (entities: StoredEntity[], rel: [string, string][] = []): ModelView => ({
    entities, relations: rel.map(([f, t]) => ({ from_key: f, to_key: t, link_type: "precedes" })) as never,
    ofType: (t) => entities.filter((x) => x.type === t),
    outgoing: (k, lt) => (lt === "precedes" ? rel.filter(([f]) => f === k).map(([, t]) => t) : []),
    incoming: (k, lt) => (lt === "precedes" ? rel.filter(([, t]) => t === k).map(([f]) => f) : []),
  });
  const base = [e("MLS-001", "Milestone", { sequence: 1 }), e("MLS-002", "Milestone", { sequence: 2 }), e("DEP-001", "Dependency", { from: "CMP-001", to: "CMP-002", strength: "hard" })];
  it("fails when what a component needs is built later, and when there is no roadmap", () => {
    const late = view([...base, e("WP-001", "WorkPackage", { milestone: "MLS-001", covers: ["CMP-001"] }), e("WP-002", "WorkPackage", { milestone: "MLS-002", covers: ["CMP-002"] })]);
    expect(runGates(late, ["G5"])[0]!.violations).toHaveLength(1);
    const sameButWrongOrder = view([...base, e("WP-001", "WorkPackage", { milestone: "MLS-001", covers: ["CMP-001"] }), e("WP-002", "WorkPackage", { milestone: "MLS-001", covers: ["CMP-002"] })], [["WP-001", "WP-002"]]);
    expect(runGates(sameButWrongOrder, ["G5"])[0]!.violations).toHaveLength(1);
    const good = view([...base, e("WP-001", "WorkPackage", { milestone: "MLS-001", covers: ["CMP-001"] }), e("WP-002", "WorkPackage", { milestone: "MLS-001", covers: ["CMP-002"] })], [["WP-002", "WP-001"]]);
    expect(runGates(good, ["G5"])[0]!.violations).toHaveLength(0);
    expect(runGates(view(base), ["G5"])[0]!.violations[0]!.message).toContain("no roadmap");
    // CMP-002 first built in WP-002 (before WP-001) and extended later in WP-003: fine.
    const extended = view([...base, e("WP-001", "WorkPackage", { milestone: "MLS-001", covers: ["CMP-001"] }), e("WP-002", "WorkPackage", { milestone: "MLS-001", covers: ["CMP-002"] }), e("WP-003", "WorkPackage", { milestone: "MLS-002", covers: ["CMP-002"] })], [["WP-002", "WP-001"]]);
    expect(runGates(extended, ["G5"])[0]!.violations).toHaveLength(0);
  });
});

describe("shared components (found live)", () => {
  it("plans an order G5 accepts when a component is built first and extended later", () => {
    const cmp = (n: number) => `CMP-00${n}`;
    const hard = [[1, 2], [1, 3], [1, 4], [3, 2], [4, 2], [4, 5]].map(([f, t]) => ({ from: cmp(f!), to: cmp(t!) }));
    const plan = planRoadmap({
      milestones: [{ name: "Core", goal: "g", demonstrable: true }, { name: "Sync", goal: "g", demonstrable: true }],
      workPackages: [
        { name: "Store", description: "d", milestone: 1, covers: [cmp(2)], after: [] },
        { name: "Scheduler", description: "d", milestone: 1, covers: [cmp(3)], after: ["Store"] },
        { name: "Progress", description: "d", milestone: 1, covers: [cmp(4)], after: ["Store", "Notifications"] },
        { name: "UI", description: "d", milestone: 1, covers: [cmp(1)], after: ["Store", "Scheduler", "Progress", "Sync in app"] },
        { name: "Notifications", description: "d", milestone: 1, covers: [cmp(5)], after: [] },
        { name: "Notify in UI", description: "d", milestone: 1, covers: [cmp(1), cmp(5)], after: ["UI", "Notifications"] },
        // Extends the store and the UI, and also touches the sync API built later.
        { name: "Sync in app", description: "d", milestone: 1, covers: [cmp(1), cmp(2), cmp(6)], after: ["Store", "Scheduler", "Progress"] },
        { name: "Sync API", description: "d", milestone: 2, covers: [cmp(6)], after: [] },
      ],
      components: [1, 2, 3, 4, 5, 6].map((n) => ({ key: cmp(n), name: cmp(n) })),
      hard,
    });
    const e = (key: string, type: string, payload: Record<string, unknown>) => ({ key, type, payload }) as unknown as StoredEntity;
    const wk = (i: number) => `WP-${String(i + 1).padStart(3, "0")}`;
    const entities = [
      ...plan.milestones.map((_, i) => e(`MLS-00${i + 1}`, "Milestone", { sequence: i + 1 })),
      ...plan.packages.map((w, i) => e(wk(i), "WorkPackage", { milestone: `MLS-00${w.milestone}`, covers: w.covers })),
      ...hard.map((d, i) => e(`DEP-00${i + 1}`, "Dependency", { ...d, strength: "hard" })),
    ];
    const rel = plan.packages.flatMap((w, i) => w.after.map((j) => [wk(j), wk(i)] as [string, string]));
    const view: ModelView = {
      entities, relations: [] as never, ofType: (t) => entities.filter((x) => x.type === t),
      outgoing: (k, lt) => (lt === "precedes" ? rel.filter(([f]) => f === k).map(([, t]) => t) : []),
      incoming: (k, lt) => (lt === "precedes" ? rel.filter(([, t]) => t === k).map(([f]) => f) : []),
    };
    expect(runGates(view, ["G5"])[0]!.violations).toEqual([]);
    // The order respects the needs: the store before the scheduler, notifications before progress.
    const at = (name: string) => plan.order.indexOf(plan.packages.findIndex((w) => w.name === name));
    expect(at("Store")).toBeLessThan(at("Scheduler"));
    expect(at("Notifications")).toBeLessThan(at("Progress"));
    expect(at("Progress")).toBeLessThan(at("UI"));
  });
});

describe("Finalize", () => {
  it("plans the roadmap and tests, refreshes knowledge and §1, audits, and moves on to Render", async () => {
    const { transport, calls } = fakeModel({ ...COGNITO_SCRIPT, ...ORACLE_SCRIPT, ...VALIDATE_SCRIPT, ...ARCHITECT_SCRIPT, ...EVOLVE_SCRIPT, ...FINALIZE_SCRIPT });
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
    expect((await getWorkflow(db, projectId))!.state).toBe("CP4");
    calls.length = 0;
    await decide(db, projectId, "CP4", { decision: "done", actor: ACTOR, recommendation: "done" });
    await drain(db, "w1", handlers);

    expect(calls.sort()).toEqual(["cognito_refresh", "nexus_roadmap", "nexus_roadmap_narrative", "overview", "veritas_cover", "veritas_final_narratives", "veritas_tests"]);
    const w = (await getWorkflow(db, projectId))!;
    // Without HOLO in this handler set the Render job waits (HOLO has its own tests), and the project is past every gate.
    expect(w.state).toBe("Render");
    const { rows: jobs } = await db.query(`SELECT engine, task, status FROM jobs WHERE project_id = $1 AND stage = 'Render'`, [projectId]);
    expect(jobs).toEqual([{ engine: "HOLO", task: "render", status: "queued" }]);
    expect(runGates(await loadModelView(db, projectId), EXIT_GATES.Finalize!).flatMap((r) => r.violations).filter((v) => v.severity === "blocking")).toEqual([]);

    const active = await listActive(db, projectId);
    const of = (t: string) => active.filter((e) => e.type === t);
    const rels = (await listRelations(db, projectId)).filter((r) => r.removed_version === null);
    const nar = (n: number) => String(of("SectionNarrative").find((x) => x.payload.section === n)!.payload.text);

    // Roadmap: two milestones (the empty third dropped), the first demonstrable; every built component covered.
    const mls = of("Milestone").sort((a, b) => Number(a.payload.sequence) - Number(b.payload.sequence));
    expect(mls.map((m) => m.payload.name)).toEqual(["Minimum planner", "Reminders"].slice(0, mls.length));
    expect(mls[0]!.payload.demonstrable).toBe(true);
    expect(mls.every((m) => /^\d{4}-\d{2}-\d{2}$/.test(String(m.payload.target_date)))).toBe(true);
    const built = of("Component").filter((c) => !c.payload.is_external).map((c) => c.key);
    const covered = new Set(of("WorkPackage").flatMap((wp) => wp.payload.covers as string[]));
    expect(built.every((k) => covered.has(k))).toBe(true);
    expect(of("WorkPackage").map((wp) => wp.payload.name)).not.toContain("Nothing known");
    // The fixture's two components depend on each other: built in one work package.
    const cycle = of("Dependency").filter((d) => d.payload.strength === "hard" && String(d.payload.to).startsWith("CMP-")).map((d) => String(d.payload.from));
    expect(of("WorkPackage").filter((wp) => (wp.payload.covers as string[]).some((k) => cycle.includes(k)))).toHaveLength(1);
    // The deadline fit is computed and put first; an overrun becomes an open question.
    expect(nar(26)).toMatch(/^Deadline fit: (Fits with|Exceeds the deadline by)/);
    const overrun = of("OpenQuestion").filter((q) => String(q.payload.question).startsWith(OVERRUN));
    expect(overrun.length).toBe(nar(26).startsWith("Deadline fit: Exceeds") ? 1 : 0);

    // Tests: unknown keys and duplicates dropped; every must-have requirement verified after the follow-up.
    const tst = of("TestStrategyItem");
    expect(tst.map((t) => t.payload.level)).toContain("system");
    expect(tst.some((t) => t.payload.description === "Unknown target.")).toBe(false);
    expect(tst.filter((t) => t.payload.description === "A student builds a plan from three exams.")).toHaveLength(1);
    const musts = [...of("FunctionalRequirement"), ...of("NonFunctionalRequirement")].filter((r) => r.payload.priority === "must");
    expect(musts.every((r) => rels.some((x) => x.link_type === "verifies" && x.to_key === r.key))).toBe(true);
    expect(nar(27)).toBe(`Coverage: ${musts.length} of ${musts.length} must-have requirement${musts.length === 1 ? " is" : "s are"} verified by at least one test.\n\nSection 27 as prose.`);
    expect(nar(23)).toBe("Section 23 as prose.");

    // COGNITO: one prerequisite for an uncovered chosen technology (duplicate and unknown dropped), team skill not assumed.
    const added = of("Prerequisite").filter((q) => q.payload.skill === "Working with the chosen framework");
    expect(added).toHaveLength(1);
    expect(added[0]!.payload).toMatchObject({ team_has_it: "unknown", learning_effort: { low: 10, likely: 20, high: 30, unit: "hours" } });
    expect(of("OpenQuestion").some((q) => String(q.payload.question).startsWith(LEARNING_NOT_ESTIMATED))).toBe(true);
    // The new paragraph is added after what §8 already said.
    expect(nar(8)).toMatch(/^Two skills matter[\s\S]+\n\nSection 8, refreshed\.$/);

    // §1 rewritten by GENESIS; §28 assembled by CORE, listing questions, findings and the depth note.
    expect(nar(1)).toBe("The project overview, rewritten from the finished blueprint.");
    const s28 = of("SectionNarrative").find((x) => x.payload.section === 28)!;
    expect(s28.creator).toBe("CORE");
    expect(nar(28)).toContain("Open questions (");
    expect(nar(28)).toContain("Shallow sections\n- 28 of 28 sections are at basic depth");
    expect(of("SectionNarrative").map((n) => n.payload.section).sort((a, b) => Number(a) - Number(b))).toEqual(Array.from({ length: 28 }, (_, i) => i + 1));
    // Findings recorded by the audit are not recorded again at the exit gate.
    const findings = of("OpenQuestion").map((q) => String(q.payload.question)).filter((q) => /^G\d+: /.test(q));
    expect(new Set(findings).size).toBe(findings.length);
    for (const f of findings) expect(nar(28)).toContain(f.slice(0, 60));
    expect(section28(await loadModelView(db, projectId)).text).toBe(nar(28));
  });
});
