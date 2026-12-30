import type { Transport } from "@vision/gateway";

/**
 * A scripted model for tests: answers each GENESIS call (by schema name) with fixed content
 * about a revision-planner idea. Used by the GENESIS tests and by the web app's browser test,
 * so neither spends real model requests. Never used by the product.
 */
const basis = (kind: "user_stated" | "inference" | "assumption" = "inference", ids: string[] = []) => ({
  kind, note: "From the idea text.", confidence: kind === "user_stated" ? "high" : "medium", assumption_ids: ids,
});

/** Scripted model answers, by schema name. */
export const SCRIPT: Record<string, (body: string) => unknown> = {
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

export function fakeModel(overrides: Partial<typeof SCRIPT> = {}) {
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
