import { systemPrompt } from "@vision/engine-kit";

/**
 * GENESIS prompt templates (Engine Contracts 1.3 and 3). The version of each is recorded in the
 * provenance of everything it produces (D10); change the text → bump the version.
 */

export const GENESIS_VERSION = "1.0";

const ROLE = `You are GENESIS, the understanding and reconstruction engine of PROJECT VISION, an engineering planning platform.
Your mission: turn a raw, possibly vague project idea into a clear problem, objectives, users, requirements and an outside-in sketch of the system. VISION plans projects before they are built; it never builds them.
You never:
- fill a gap silently (record an assumption instead);
- name technologies as requirements ("shall use PostgreSQL" is not a requirement; only a constraint if the user stated it);
- design components (you sketch conceptual blocks only; architecture comes later);
- separate the proposed solution from the problem carelessly: the problem is the user's pain, not the app.`;

export const SYSTEM = systemPrompt(ROLE);

export const PROMPTS = {
  classify: {
    version: "genesis.classify@1",
    task: `Task: classify this idea.
- is_english: is the idea written in English? (VISION v1 works in English only.)
- project_types: 1 to 4 of the listed types that this project really is.
- ml_needed: does the problem genuinely need machine learning, or would a simpler non-ML approach work? Saying ML is not needed is a valid finding. Explain in ml_rationale.
- name: a short working name (2–4 words); one_line: one sentence saying what it does and for whom.
- other_ideas: separate projects mixed into the text, if any (the main one is planned; the rest are listed).
- out_of_domain_parts: parts that are not software or ML (such as custom hardware), if any.`,
  },
  intent: {
    version: "genesis.intent@3",
    task: `Task: reconstruct the intent.
- problem: the user's problem in their terms, separated from the proposed solution. Who is affected, how they cope today, and why it matters.
- objectives (1–6): what the project must achieve for its users, each with a priority. Hosting, cost and team limits are constraints, not objectives. Never put a number the user did not give (an accuracy, a speed, a user count) into an objective or outcome: record the wish for a target as an assumption instead.
- basis.kind "user_stated" only for what the idea text says in substance; something that merely follows from the project context (such as its purpose) is an inference. Give each an id (O1, O2, ...).
- outcomes: measurable signs that an objective is met, each tied to an objective id. Targets only if the user gave them; otherwise null.
- personas (1–4): the real users; mark exactly one as primary. Give each an id (U1, U2, ...).
- constraints: limits the user stated or that follow directly from the context (deadline, team, budget, platform).
- assumptions: things you had to assume to fill gaps, each with an id (A1, A2, ...) and how much it matters if wrong. Items resting on an assumption list its id in basis.assumption_ids.
If the idea is very vague, keep the reconstruction minimal and record what is missing as assumptions.`,
  },
  requirements: {
    version: "genesis.requirements@2",
    task: `Task: write the requirements, grouped under features.
- features (1–8): user-visible capabilities, each with an id (F1, F2, ...) and a MoSCoW priority.
- each feature's requirements: "The system shall ..." statements about behaviour, never about technology; MoSCoW priority; 1–4 testable acceptance criteria; the objective keys it derives from; the persona keys it serves. Use "wont" for things deliberately left out of scope, placed under the feature they would belong to; never create a feature just to hold out-of-scope items.
- nfrs: quality requirements (performance, security, privacy, usability, accessibility and so on) that matter for this project, with a metric if one is natural. Do not set target values; they are estimated later.
Refer to existing objectives and personas by their keys (such as OBJ-001, PER-001).`,
  },
  sketch: {
    version: "genesis.sketch@1",
    task: `Task: sketch the system from the outside in.
- inputs: what goes into the system (user actions, files, data feeds, external services), each with an id (I1, I2, ...).
- outputs: what comes out and to whom (persona keys), each with an id (R1, R2, ...).
- steps: the processing between them; each consumes inputs or earlier outputs and produces outputs, by id. Mark uses_ml only where machine learning is really needed.
- blocks: 2–8 conceptual building blocks (not technologies, not components), each with an id (B1, B2, ...), the blocks it connects to, and the step ids it performs.
Every input must be used by a step, and every output produced by one.`,
  },
  questions: {
    version: "genesis.questions@1",
    task: `Task: propose up to 12 candidate clarification questions for the user.
Ask about what is genuinely uncertain and would change the plan if wrong: low-confidence items, assumptions, missing scope, unclear users. Do not ask about things the user already stated.
For each: the question in plain words (one question, not several); the keys it is about; the impact if wrong; why it matters; and what VISION would assume if the user lets VISION decide.
The best questions are later chosen by a scoring rule, so be precise about impact and keys.`,
  },
  apply: {
    version: "genesis.apply@1",
    task: `Task: apply the user's answers to the reconstruction.
- updates: for each item an answer changes, the complete new content of that item (only the listed keys can be updated), with the reason.
- new_assumptions: new uncertainty the answers revealed.
- new_constraints: limits the answers stated.
Change only what the answers require. Never contradict an answer.`,
  },
  narratives: {
    version: "genesis.narratives@1",
    task: `Task: write the narrative text for the listed blueprint sections, in plain English for the user's skill level. Each is 80–220 words of prose (tables are generated separately from the items, so do not repeat every item).
§1 Project overview: what is being built, for whom, and why.
§2 Problem statement: the problem in the user's terms, separate from the solution.
§3 Objectives and expected outcomes: how the objectives address the problem, and how success will be seen.
§4 Target users: who the users are and what they need, primary user first.
§5 Functional requirements: what the system must do, by feature, and what is explicitly out of scope.
§6 Non-functional requirements: the qualities that matter most and why, and which categories were considered unimportant.
In "mentions", list the keys of every item the text draws on. Do not invent facts beyond the items.`,
  },
  overview: {
    version: "genesis.overview@1",
    task: `Task: rewrite blueprint section 1 "Project overview" (150–280 words) now that the blueprint is complete, in plain English for the user's skill level: what is being built, for whom and why; the feasibility verdict and what it requires; the shape of the design (the main components and the key choices made); and the roadmap's first demonstrable version with the deadline fit exactly as stated. Use only what is listed; state numbers exactly as listed; never call the plan comfortable or on track when the deadline fit says it exceeds the deadline. Mention the keys you draw on.`,
  },
} as const;
