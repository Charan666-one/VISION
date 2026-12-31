/** Scripted ATLAS, NEXUS and QUANTUM (MapAndQuantify) answers for tests, built from the prompt text as a model would. */

const keys = (body: string, prefix: string) => [...new Set([...body.matchAll(new RegExp(`\\[(${prefix}-\\d+)\\]`, "g"))].map((m) => m[1]!))];
const mustShould = (body: string) => [...body.matchAll(/\[(FR-\d+)\] FunctionalRequirement \[(?:must|should)\]/g)].map((m) => m[1]!);
const narrative = (sections: number[]) => (body: string) => ({
  sections: sections.map((section) => ({ section, text: `Section ${section} as prose, drawing on ${keys(body, "CMP")[0] ?? "the design"}.`, mentions: [...keys(body, "CMP").slice(0, 2), "CMP-999"] })),
});

export const ARCHITECT_SCRIPT: Record<string, (body: string) => unknown> = {
  atlas_decompose: (body) => {
    const frs = mustShould(body);
    const blk = keys(body, "BLK");
    const nfr = keys(body, "NFR");
    return {
      components: [
        // The last must/should requirement is left out on purpose: the follow-up call assigns it.
        { id: "C1", name: "Planner web app", kind: "frontend", purpose: "The screens students use to enter exams and follow their plan.", is_external: false, responsibilities: ["Show the daily plan", "Collect exam dates and topics"], implements: frs.slice(0, 1), refines_blocks: blk.slice(0, 1), confidence: "medium" },
        { id: "C2", name: "Planning service", kind: "backend_service", purpose: "Builds and stores revision plans.", is_external: false, responsibilities: ["Build the plan", "Store progress"], implements: [...frs.slice(1, -1), ...nfr.slice(0, 1), "FR-999"], refines_blocks: blk.slice(1), confidence: "medium" },
        { id: "C3", name: "Email provider", kind: "external_component", purpose: "Sends reminder emails.", is_external: true, responsibilities: [], implements: [], refines_blocks: [], confidence: "high" },
        { id: "C4", name: "Analytics engine", kind: "worker", purpose: "Serves no requirement: left out by code.", is_external: false, responsibilities: ["Count things"], implements: [], refines_blocks: [], confidence: "low" },
      ],
      sizing_note: "Two parts the team builds suit one developer and a short deadline.",
    };
  },
  atlas_assign: (body) => {
    const missing = [...body.matchAll(/\[(FR-\d+)\] FunctionalRequirement/g)].map((m) => m[1]!);
    const cmp = keys(body, "CMP");
    return { assignments: missing.map((requirement) => ({ requirement, component: cmp[1] ?? cmp[0]! })) };
  },
  atlas_interfaces: (body) => {
    const cmp = keys(body, "CMP");
    const per = keys(body, "PER");
    return {
      interfaces: [
        { name: "Planner screens", style: "ui", provider: cmp[0]!, consumers: [...per, "CMP-999"], operations: [{ name: "View plan", purpose: "See today's sessions", inputs: "The student", outputs: "The sessions for today", errors: null }] },
        { name: "Plan service", style: "rest", provider: cmp[1]!, consumers: [cmp[0]!], operations: [{ name: "Build plan", purpose: "Create a plan from exams and topics", inputs: "Exam dates and topics", outputs: "A day-by-day plan", errors: "No exams given" }] },
        { name: "Reminders", style: "other", provider: cmp[2]!, consumers: [cmp[1]!], operations: [{ name: "Send reminder", purpose: "Email a student", inputs: "Address and text", outputs: "Delivery status", errors: null }] },
        { name: "Dropped", style: "rest", provider: "CMP-999", consumers: [], operations: [{ name: "x", purpose: "x", inputs: "x", outputs: "x", errors: null }] },
      ],
    };
  },
  atlas_data: (body) => {
    const cmp = keys(body, "CMP");
    return {
      entities: [
        { id: "E1", name: "Exam", description: "An exam the student is preparing for.", attributes: [{ name: "date", type: "date", required: true, description: null }, { name: "subject", type: "text", required: true, description: null }], identifier: ["subject", "date"], associations: [{ target: "E2", cardinality: "one_to_many", description: "An exam covers topics." }, { target: "E9", cardinality: "one_to_one", description: "Unknown: dropped." }] },
        { id: "E2", name: "Topic", description: "A topic to revise.", attributes: [{ name: "title", type: "text", required: true, description: null }], identifier: ["title"], associations: [] },
      ],
      stores: [{ name: "Plan database", kind: "relational", holds: ["E1", "E2"], used_by: [cmp[1]!, "CMP-999"], rationale: "Exams, topics and sessions are related records." }],
    };
  },
  atlas_tech: (body) => {
    const cmp = keys(body, "CMP");
    const con = keys(body, "CON");
    const apr = keys(body, "APR");
    const pg = { name: "PostgreSQL", category: "database", description: "Relational database.", maturity: "mature", learning_cost: "medium", license: "PostgreSQL License" };
    return {
      decisions: [
        { question: "What overall architecture style should the system use?", applies_to: cmp, options: [{ name: "Single web app with a backend", category: "other", description: "One web front end and one service.", maturity: "mature", learning_cost: "low", license: null }, { name: "Mobile app with a backend", category: "other", description: "A phone app and one service.", maturity: "mature", learning_cost: "high", license: null }], single_option_reason: null, criteria: [{ name: "Learning cost", description: "Time to learn for this team." }, { name: "Fit", description: "How well it meets the requirements." }], rationale: "A web app is quicker to learn; a mobile app reaches students where they study.", constrained_by: con.slice(0, 1), evidence: apr.slice(0, 1) },
        { question: "Which database should store plans?", applies_to: [...keys(body, "DST")], options: [pg, { name: "SQLite", category: "database", description: "Embedded database.", maturity: "mature", learning_cost: "low", license: "Public domain" }], single_option_reason: null, criteria: [{ name: "Learning cost", description: "Time to learn." }, { name: "Hosting", description: "How easy it is to host." }], rationale: "PostgreSQL scales; SQLite is simplest.", constrained_by: [], evidence: [] },
        { question: "Where should the data live long term?", applies_to: [], options: [pg], single_option_reason: "It is already the strongest database candidate.", criteria: [{ name: "Fit", description: "Fit with the data." }], rationale: "Same database as above.", constrained_by: ["CON-999"], evidence: [] },
      ],
    };
  },
  atlas_infra: (body) => ({
    elements: [{ name: "Managed hosting", kind: "hosting", description: "A platform that runs the web app and service.", sizing: "One small instance is enough for a few hundred students.", hosts: [...keys(body, "CMP").slice(0, 2), ...keys(body, "DST")] }],
  }),
  atlas_narratives_a: narrative([13, 14, 15]),
  atlas_narratives_b: narrative([18, 19, 20, 21]),

  nexus_relations: (body) => {
    const cmp = keys(body, "CMP");
    const inf = keys(body, "INF");
    const dst = keys(body, "DST");
    const per = keys(body, "PER");
    const den = keys(body, "DEN");
    return {
      dependencies: [
        { from: cmp[0]!, to: cmp[1]!, kind: "runtime", strength: "hard", rationale: "The web app calls the planning service." },
        // A cycle with the line above: found by code and raised as a question.
        { from: cmp[1]!, to: cmp[0]!, kind: "runtime", strength: "hard", rationale: "The service pushes updates to the app." },
        { from: cmp[1]!, to: inf[0]!, kind: "deployment", strength: "hard", rationale: "Runs on the hosting." },
        { from: cmp[1]!, to: cmp[1]!, kind: "build", strength: "soft", rationale: "Self dependency: dropped." },
        { from: cmp[0]!, to: cmp[1]!, kind: "runtime", strength: "hard", rationale: "Duplicate: dropped." },
      ],
      flows: [
        { from: per[0]!, to: cmp[0]!, carries: den, description: "The student enters exams and topics.", trigger: "The student saves", frequency: "a few times a week", sensitive: false },
        { from: cmp[1]!, to: dst[0]!, carries: den, description: "Plans and progress are stored.", trigger: "A plan is built", frequency: "daily", sensitive: true },
        { from: "CMP-999", to: cmp[0]!, carries: [], description: "Unknown endpoint: dropped.", trigger: null, frequency: null, sensitive: false },
      ],
    };
  },
  nexus_narratives: (body) => ({ sections: [16, 17].map((section) => ({ section, text: `Section ${section} as prose.`, mentions: keys(body, "DEP").slice(0, 2) })) }),

  quantum_estimates: (body) => {
    const cmp = [...body.matchAll(/\[(CMP-\d+)\] [^\n]*\((?!external)/g)].map((m) => m[1]!);
    return {
      assumptions: [{ id: "A1", statement: "Existing calendar libraries are reused." }, { id: "A2", statement: "The free hosting tier covers a few hundred students." }],
      // The first range is given high-first: code sorts it.
      components: cmp.map((key, i) => ({ key, hours: i === 0 ? { low: 90, likely: 60, high: 40 } : { low: 30, likely: 50, high: 90 }, assumption_ids: ["A1"], basis: "Similar student projects." })),
      infrastructure: keys(body, "INF").map((key) => ({ key, monthly_cost: { low: 0, likely: 5, high: 20 }, price_basis: "assumption", assumption_ids: ["A2", "A9"], basis: "Free tier, then the smallest paid plan." })),
      currency: "USD",
      confidence: "medium",
    };
  },
  quantum_scores: (body) => {
    const decisions = [...body.matchAll(/\[(DEC-\d+)\] [^\n]*/g)].map((m) => m[0]);
    return {
      decisions: decisions.map((line) => {
        const key = line.match(/DEC-\d+/)![0];
        const options = [...line.matchAll(/(TEC-\d+) /g)].map((m) => m[1]!);
        const crits = [...line.matchAll(/(CRT-\d+) /g)].map((m) => m[1]!);
        return {
          key,
          importance: crits.map((criterion, i) => ({ criterion, importance: i === 0 ? 4 : 2 })),
          // The first option scores best on the first criterion: it wins.
          scores: options.flatMap((option, oi) => crits.map((criterion, ci) => ({ option, criterion, value: oi === 0 && ci === 0 ? 9 : 5, justification: "Judged for this team." }))),
        };
      }),
    };
  },
  quantum_narrative: (body) => ({ text: "Section 22 as prose with ranges.", mentions: keys(body, "EST").slice(0, 3) }),
};
