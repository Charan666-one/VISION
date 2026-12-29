import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  answerQuestions,
  costSummary,
  dbMeter,
  decide,
  drain,
  getWorkflow,
  listActive,
  listEntities,
  startWorkflow,
  submitProposal,
  userActor,
  type Db,
} from "@vision/core";
import { DEFAULT_TIERS, ModelGateway, type Transport } from "@vision/gateway";
import { freshDb, inference, newProject, proposal, create } from "../../core/test/helpers";
import { ASSUME_MARKER, genesisHandlers, inventedNumbers, rankQuestions, splitQuestion } from "../src";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await freshDb()));
afterAll(async () => close());

const basis = (kind: "user_stated" | "inference" | "assumption" = "inference", ids: string[] = []) => ({
  kind, note: "From the idea text.", confidence: kind === "user_stated" ? "high" : "medium", assumption_ids: ids,
});

/** Scripted model answers, by schema name. */
const SCRIPT: Record<string, (body: string) => unknown> = {
  classify: () => ({
    is_english: true, project_types: ["web_app"], ml_needed: false, ml_rationale: "Scheduling rules are enough; no learning from data is needed.",
    name: "Revision Planner", one_line: "Plans exam revision for university students from their lecture notes.", other_ideas: [], out_of_domain_parts: [],
  }),
  intent: () => ({
    problem: { statement: "Students leave revision too late and cannot tell which topics need the most time.", affected_users: "University students before exams", current_workarounds: "Paper timetables", impact: "Lower grades and stress.", basis: basis("user_stated") },
    objectives: [
      { id: "O1", statement: "Give each student a realistic day-by-day revision plan", priority: "must", basis: basis("user_stated") },
      { id: "O2", statement: "Show progress against the plan", priority: "should", basis: basis() },
    ],
    outcomes: [{ objective_id: "O1", description: "Students follow a plan", indicator: "Share of planned sessions completed", target: "70% of sessions", timeframe: null, basis: basis() }],
    personas: [{ id: "U1", name: "Undergraduate student", description: "A student revising for end-of-term exams.", goals: ["Pass exams"], pain_points: ["Starts too late"], technical_proficiency: "medium", is_primary: true, basis: basis() }],
    constraints: [{ category: "team", statement: "One developer builds it.", hard: true, basis: basis("user_stated") }],
    assumptions: [{ id: "A1", statement: "Students upload notes as PDF files.", impact_if_wrong: "medium" }],
  }),
  requirements: () => ({
    features: [{
      id: "F1", name: "Revision plan", description: "Builds and adjusts the plan.", priority: "must",
      requirements: [
        { statement: "The system shall build a revision plan from the exam dates and topics.", rationale: null, priority: "must", acceptance_criteria: ["A plan covers every topic before its exam."], objective_ids: ["OBJ-001"], persona_ids: ["PER-001"], basis: basis() },
        { statement: "The system shall let students mark sessions as done.", rationale: null, priority: "should", acceptance_criteria: ["A done session is shown as done."], objective_ids: ["OBJ-002"], persona_ids: ["PER-001"], basis: basis() },
        { statement: "The system shall not grade students' answers.", rationale: "Out of scope.", priority: "wont", acceptance_criteria: ["No grading feature exists."], objective_ids: [], persona_ids: [], basis: basis() },
      ],
    }],
    nfrs: [{ category: "usability", statement: "A student can create a first plan in under five minutes.", metric: "time to first plan", priority: "should", objective_ids: ["OBJ-001"], basis: basis("assumption", ["ASM-002"]) }],
  }),
  sketch: () => ({
    inputs: [
      { id: "I1", name: "Lecture notes", kind: "file", description: "PDF notes", example: null },
      { id: "I2", name: "Exam dates", kind: "user_action", description: "Dates entered by the student", example: null },
    ],
    outputs: [{ id: "R1", name: "Revision plan", kind: "ui_view", description: "Day-by-day plan", persona_ids: ["PER-001"] }],
    steps: [{ id: "S1", name: "Plan sessions", description: "Spreads topics over the days before each exam.", consumes: ["I1", "I2"], produces: ["R1"], uses_ml: false }],
    blocks: [
      { id: "B1", name: "Planner", role: "Works out the sessions.", connects_to: ["B2"], performs: ["S1"] },
      { id: "B2", name: "Notes intake", role: "Reads the uploaded notes.", connects_to: ["B1"], performs: [] },
    ],
  }),
  questions: (body) => {
    const first = (prefix: string) => new RegExp(`\\[(${prefix}-\\d+)\\]`).exec(body)?.[1] ?? `${prefix}-001`;
    return {
    candidates: [
      { question: "How many hours a day can students revise?", about: [first("FR"), first("OBJ")], impact_if_wrong: "high", why_it_matters: "It sets the plan's size.", if_assumed: "Two hours on weekdays and four at weekends." },
      { question: "Will notes always be PDFs?", about: [first("ASM")], impact_if_wrong: "medium", why_it_matters: "It decides what intake must read.", if_assumed: "Notes are PDF files." },
      { question: "Do you want a mobile app?", about: ["NOPE-999"], impact_if_wrong: "low", why_it_matters: "Platform.", if_assumed: "Web only." },
    ],
    };
  },
  apply: (body) => {
    const key = /\[(FR-\d+)\]/.exec(body)?.[1] ?? "FR-001";
    return {
      updates: [{ key, reason: "The student revises two hours a day.", payload: { statement: "The system shall build a revision plan from the exam dates, topics and the student's daily hours.", rationale: null, priority: "must", acceptance_criteria: ["A plan never schedules more than the daily hours."] } }],
      new_assumptions: [], new_constraints: [{ category: "time", statement: "Students revise at most two hours a day.", hard: false, from_question: "OQ-002" }],
    };
  },
  narratives: (body) => {
    const sections = /Write sections ([\d, ]+) only/.exec(body)![1]!.split(",").map((s) => Number(s.trim()));
    return { sections: sections.map((n) => ({ section: n, text: `Section ${n} narrative for the revision planner, drawing on the problem (PRB\u2011001) and objectives.`, mentions: ["PRB\u2011001", "OBJ-001", "NOPE-1"] })) };
  },
};

function fakeModel(overrides: Partial<typeof SCRIPT> = {}) {
  const calls: string[] = [];
  const transport: Transport = async (_url, init) => {
    const body = JSON.parse(init.body);
    const name = body.response_format.json_schema.name as string;
    calls.push(name);
    const user = body.messages.at(-1).content as string;
    const content = JSON.stringify((overrides[name] ?? SCRIPT[name]!)(user));
    const text = JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 2000, completion_tokens: 800 } });
    return { status: 200, headers: { get: () => null }, text: async () => text };
  };
  return { transport, calls };
}

function gateway(t: Transport) {
  return new ModelGateway({ tiers: DEFAULT_TIERS, meter: dbMeter(db), budgetUsd: 1, transport: t, sleep: async () => {} });
}

const CTX = {
  name: null, one_line: null, purpose: "academic", deadline: null, team_size: 1, skill_level: "intermediate",
  hours_per_week: null, monthly_budget: null, project_types: [], enabled_packs: [],
};

async function intake(projectId: string, idea: string, ctx: Record<string, unknown> = CTX) {
  const r = await submitProposal(db, { projectId, writer: "user", producedBy: userActor("u"), origin: "user_edit" }, proposal("user", [
    create(1, "Idea", { raw_text: idea, submitted_at: new Date().toISOString() }, { ...inference, kind: "user_stated" }),
    create(2, "ProjectContext", ctx, { ...inference, kind: "user_stated" }),
  ]));
  expect(r.status).toBe("committed");
}

/** Only this project's jobs run (the queue is shared across the test file's projects). */
async function only(projectId: string) {
  await db.query(`UPDATE jobs SET status = 'cancelled' WHERE project_id <> $1 AND status = 'queued'`, [projectId]);
}

const IDEA = "An app that helps university students plan revision from their lecture notes and exam dates. I am building it alone.";

describe("GENESIS from idea to Checkpoint 1", () => {
  it("classifies, reconstructs, asks ranked questions, applies answers and confirms the baseline", async () => {
    const { transport, calls } = fakeModel();
    const handlers = genesisHandlers(gateway(transport));
    const { projectId } = await newProject(db);
    await intake(projectId, IDEA);
    await startWorkflow(db, projectId);
    await only(projectId);
    await drain(db, "w1", handlers);

    let w = (await getWorkflow(db, projectId))!;
    expect(w.state).toBe("CP1");
    expect(calls).toEqual(["classify", "intent", "requirements", "sketch", "questions"]);

    const active = await listActive(db, projectId);
    const of = (t: string) => active.filter((e) => e.type === t);
    const ctx = of("ProjectContext")[0]!;
    expect(ctx.payload.project_types).toEqual(["web_app"]);
    expect(ctx.payload.name).toBe("Revision Planner");
    expect(ctx.payload.purpose).toBe("academic"); // the user's field is untouched
    expect(of("Problem")).toHaveLength(1);
    expect(of("Objective")).toHaveLength(2);
    expect(of("FunctionalRequirement")).toHaveLength(3);
    expect(of("ProcessingStep")[0]!.payload.consumes).toHaveLength(2);
    expect(of("ConceptualBlock")).toHaveLength(2);
    // The NFR rests on an assumption: its provenance links it.
    expect(of("NonFunctionalRequirement")[0]!.provenance).toMatchObject({ kind: "assumption", assumption_refs: ["ASM-002"] });
    // An invented figure makes the outcome rest on an Assumption that says so.
    const outcome = of("Outcome")[0]!;
    expect(outcome.provenance.kind).toBe("assumption");
    const why = active.find((e) => e.key === outcome.provenance.assumption_refs[0])!;
    expect(why.payload.statement).toContain("The figure 70 in this outcome is VISION's estimate");
    // Provenance records the prompt version and model (D10).
    expect(of("Problem")[0]!.produced_by).toMatchObject({ prompt_version: "genesis.intent@3", model_id: "openai/gpt-oss-120b" });

    // Questions: ranked, the unresolvable one dropped, each carrying what VISION would assume.
    const questions = of("OpenQuestion").filter((q) => q.payload.target_checkpoint === 1 && (q.payload.question as string).includes(ASSUME_MARKER));
    expect(questions).toHaveLength(2);
    const top = questions.find((q) => splitQuestion(q.payload.question as string).question.startsWith("How many hours"))!;
    expect(top.payload.severity).toBe("affects_verdict");
    const pdf = questions.find((q) => q !== top)!;

    // The user answers one and lets VISION assume the other, then confirms.
    expect((await answerQuestions(db, projectId, [{ key: top.key, answer: "Two hours a day." }, { key: pdf.key, assume: true }], userActor("u"))).status).toBe("committed");
    await decide(db, projectId, "CP1", { decision: "confirm", actor: userActor("u"), shown: active.map((e) => e.key), recommendation: "confirm" });
    await drain(db, "w1", handlers);

    w = (await getWorkflow(db, projectId))!;
    expect(w.state).toBe("Research"); // waits there for ORACLE and COGNITO, which are not built yet
    expect(calls.slice(5)).toEqual(["apply", "narratives", "narratives"]);

    const after = await listActive(db, projectId);
    const fr1 = after.find((e) => e.key === "FR-001")!;
    expect(fr1.payload.statement).toContain("daily hours");
    expect(fr1.status).toBe("confirmed");
    expect(after.find((e) => e.type === "Constraint" && e.payload.category === "time")?.provenance.kind).toBe("user_stated");
    const assumed = after.find((e) => e.type === "Assumption" && e.payload.origin === "user_let_vision_assume")!;
    expect(assumed.payload.statement).toBe("Notes are PDF files.");
    // The won't requirement is not shown at CP1, so it is not confirmed.
    expect(after.find((e) => e.type === "FunctionalRequirement" && e.payload.priority === "wont")!.status).toBe("proposed");
    // Narratives §1–§6, with unknown keys dropped from mentions.
    const narr = after.filter((e) => e.type === "SectionNarrative");
    expect(narr.map((n) => n.payload.section).sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(narr[0]!.payload.mentions).toEqual(["PRB-001", "OBJ-001"]);
    expect(narr[0]!.payload.text).toContain("(PRB-001)");

    // Every call is in the cost ledger.
    const cost = await costSummary(db, projectId);
    expect(cost.reduce((s, c) => s + c.calls, 0)).toBe(8);
    expect(cost.every((c) => c.errors === 0)).toBe(true);
  });

  it("revise reconstructs again, replacing its earlier unconfirmed work", async () => {
    const { transport } = fakeModel();
    const handlers = genesisHandlers(gateway(transport));
    const { projectId } = await newProject(db);
    await intake(projectId, IDEA);
    await startWorkflow(db, projectId);
    await only(projectId);
    await drain(db, "w1", handlers);
    const before = (await listActive(db, projectId)).filter((e) => e.type === "Objective").length;
    await decide(db, projectId, "CP1", { decision: "revise", actor: userActor("u") });
    await only(projectId);
    await drain(db, "w1", handlers);
    expect((await getWorkflow(db, projectId))!.state).toBe("CP1");
    const active = await listActive(db, projectId);
    expect(active.filter((e) => e.type === "Objective")).toHaveLength(before);
    expect(active.filter((e) => e.type === "Problem")).toHaveLength(1);
    expect(active.filter((e) => e.type === "OpenQuestion" && (e.payload.question as string).includes(ASSUME_MARKER))).toHaveLength(2);
    const rejected = await listEntities(db, projectId, { statuses: ["rejected"] });
    expect(rejected.some((e) => e.type === "Problem")).toBe(true);
  });

  it("keeps a name the user wrote and stops for input on a non-English idea", async () => {
    const { transport } = fakeModel({ classify: () => ({ ...(SCRIPT.classify!("") as object), is_english: false }) });
    const handlers = genesisHandlers(gateway(transport));
    const { projectId } = await newProject(db);
    await intake(projectId, "Una aplicación para planificar el estudio.", { ...CTX, name: "Mi plan" });
    await startWorkflow(db, projectId);
    await only(projectId);
    await drain(db, "w1", handlers);
    const w = await getWorkflow(db, projectId);
    expect(w!.status).toBe("waiting_input");
    expect(w!.status_reason).toContain("English");
  });

  it("does not call the model at all once the budget is spent", async () => {
    const { transport, calls } = fakeModel();
    const gw = new ModelGateway({ tiers: DEFAULT_TIERS, meter: dbMeter(db), budgetUsd: 0, transport, sleep: async () => {} });
    const { projectId } = await newProject(db);
    await intake(projectId, IDEA);
    await startWorkflow(db, projectId);
    await only(projectId);
    await drain(db, "w1", genesisHandlers(gw));
    expect(calls).toEqual([]);
    expect((await getWorkflow(db, projectId))!.status).toBe("paused_budget");
  });
});

describe("figures the user never gave", () => {
  it("are detected against the user's own text", () => {
    expect(inventedNumbers("Reach 80% accuracy for 2 crops", "Detect disease in 2 crops")).toEqual(["80"]);
    expect(inventedNumbers("Plan for 12 weeks", "over 12 weeks")).toEqual([]);
  });
});

describe("question ranking", () => {
  it("scores impact × (1 + dependants), drops unknown keys and duplicates, keeps at most 7", () => {
    const e = (key: string, assumption_refs: string[] = []) => ({ key, provenance: { assumption_refs } }) as never;
    const slice = {
      byKey: new Map([["FR-001", e("FR-001")], ["ASM-001", e("ASM-001")], ["OBJ-001", e("OBJ-001")]]),
      entities: [e("FR-001", ["ASM-001"]), e("NFR-001", ["ASM-001"]), e("OBJ-001")],
      relations: [{ from_key: "FR-001", to_key: "OBJ-001" }] as never[],
    };
    const ranked = rankQuestions([
      { question: "A?", about: ["OBJ-001"], impact_if_wrong: "low" },
      { question: "B?", about: ["ASM-001"], impact_if_wrong: "medium" },
      { question: "b?", about: ["ASM-001"], impact_if_wrong: "high" },
      { question: "C?", about: ["XX-999"], impact_if_wrong: "high" },
      ...Array.from({ length: 10 }, (_, i) => ({ question: `Q${i}?`, about: ["FR-001"], impact_if_wrong: "low" as const })),
    ], slice);
    expect(ranked).toHaveLength(7);
    expect(ranked[0]).toMatchObject({ index: 1, score: 6 }); // medium (2) × (1 + 2 dependants)
    expect(ranked.some((r) => r.index === 2 || r.index === 3)).toBe(false);
  });
});
