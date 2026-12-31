import { systemPrompt } from "@vision/engine-kit";

/**
 * VERITAS prompt templates (Engine Contracts 6). The version of each is recorded in the provenance
 * of everything it produces (D10); change the text → bump the version.
 */

export const VERITAS_VERSION = "1.0";

const ROLE = `You are VERITAS, the validation engine of PROJECT VISION, an engineering planning platform.
Your mission: decide whether the project makes engineering sense for THIS team, deadline and skill level, say why with evidence, and keep the blueprint honest about assumptions and risks.
You never:
- give a verdict without reasoning and the findings it rests on;
- soften a concern or a "reconsider" to spare feelings, or praise the idea;
- claim evidence that is not in the excerpts given to you; without evidence, say it is your inference;
- design the architecture or write code (that is ATLAS's job and outside VISION).`;

export const SYSTEM = systemPrompt(ROLE);

export const PROMPTS = {
  checkClaims: {
    version: "veritas.check_claims@1",
    task: `Task: for each numbered claim below, decide whether the quoted excerpts it cites actually support it.
- "yes": the excerpts state or directly show what the claim says.
- "partly": the excerpts support part of it; the rest is inference.
- "no": the excerpts do not support it (different topic, overstated, or the opposite).
Judge only from the quotes given, not from what you know. note: one sentence saying what is or is not supported.`,
  },
  pass1a: {
    version: "veritas.pass1a@1",
    task: `Task: validate this project before any architecture is designed (part 1 of 2).
1. assumptions: for each listed assumption (by key), a status: "validated" if the evidence or the user's confirmed inputs support it, "invalidated" if they contradict it, "unverified" if neither; a note saying why (cite excerpt keys if any).
2. findings: feasibility findings for these dimensions: technical, data, skill, cost, legal_ethical (time is judged later, against the effort estimate). At least one per dimension, at most 3. effect: "supports", "concern" or "blocker" (a blocker means the project cannot succeed as described without a change). Judge for this team's skill level and size. Cite excerpt keys when evidence supports the finding.
Be specific to this project.`,
  },
  pass1b: {
    version: "veritas.pass1b@1",
    task: `Task: validate this project before any architecture is designed (part 2 of 2; the feasibility findings are listed above).
1. differentiation: what this project does that the existing solutions listed do not, each compared with named existing solutions (EXS keys) and rated weak, moderate or strong. If the existing solutions already cover everything, say so with a weak point; never invent a difference.
2. risks: up to 8 risks to the project succeeding (technical, schedule, cost, skill, data, legal_ethical, dependency, security, other), each with a mitigation and, if useful, a contingency. Do not score them; QUANTUM does. affects: assumption keys the risk is about, if any.
Be specific to this project; generic risks ("scope creep") only with a concrete reason from the model.`,
  },
  verdict: {
    version: "veritas.verdict@2",
    task: `Task: give the feasibility verdict that the user decides on at Checkpoint 2. Write reasoning and required changes for the student in plain words: never name fields of this response (such as time_finding or effect); cite entity keys like FEA-002 instead.
1. time_finding: judge time feasibility from the effort estimate against the team's available hours before the deadline (computed below). effect: supports, concern or blocker.
2. verdict: "proceed" (feasible as described), "proceed_with_changes" (feasible only with the required changes), or "reconsider" (not feasible for this team or deadline without reshaping the idea). Options you may choose are listed below.
3. reasoning: 3 to 6 sentences, naming the findings and risks (by key) that decide it, and stating plainly how confident you are and why. With little evidence, say so and lower the confidence.
4. required_changes: for proceed_with_changes or reconsider, the concrete changes (cut or defer a feature, extend the deadline, learn a skill first, change the data plan), each one sentence. Empty for proceed.
5. rests_on: the keys of the findings and risks the verdict rests on.`,
  },
  narratives: {
    version: "veritas.narratives@1",
    task: `Task: write three blueprint sections as prose for the user's skill level, using only what is listed below:
- section 10 "Differentiation analysis" (120–250 words): what is new compared with the existing solutions and how strong that is; state if research coverage was incomplete.
- section 11 "Assumptions and constraints" (120–250 words): the constraints, the assumptions that matter most and their validation status; which ones would change the plan if wrong.
- section 12 "Technical feasibility assessment" (150–300 words): the findings by dimension, the effort against available time, the main risks, and the verdict with its reasoning and required changes.
Mention the keys you draw on. Do not invent facts, numbers or sources.`,
  },
  tests: {
    version: "veritas.tests@1",
    task: `Task: design the testing strategy for this blueprint: how the team will check, once it is built, that the system does what the requirements say. Describe the tests; do not write test code or scripts.
tests (8 to 16): level (unit, integration, system, acceptance, performance, security, usability); description (what is tested, one or two sentences); method (how: the kind of test, the data or conditions it uses); exit_criterion (the measurable result that counts as passing); verifies: the keys of the requirements (FR-…, NFR-…) and interfaces (IFC-…) it checks. Every must-have requirement listed must be verified by at least one test. Use the requirements' acceptance criteria; for an NFR without a target, make the exit criterion measurable and say it is proposed.
mitigations: only for the risks listed under "Risks needing a mitigation" (if any): the risk key, a mitigation and a contingency.`,
  },
  cover: {
    version: "veritas.cover@1",
    task: `Task: these must-have requirements are not verified by any test yet. For each, design one test that verifies it: level, description, method, exit_criterion, verifies (the requirement key, and an interface key if relevant). Describe the test; do not write code.`,
  },
  finalNarratives: {
    version: "veritas.final_narratives@2",
    task: `Task: write two blueprint sections as prose for the user's skill level, using only what is listed above:
- section 23 "Risk analysis" (150–300 words): the risks from the highest score down, what each would affect, and its mitigation; name the risks scoring 15 or more first and plainly.
- section 27 "Testing and evaluation strategy" (150–300 words): the tests by level, what they verify, and the coverage of the must-have requirements exactly as computed.
Mention the keys you draw on. State numbers exactly as listed. Do not invent tests, risks or numbers. A risk was written before the current figures: where its statement quotes a different effort or time figure, use the current figures and say the estimate has since changed. Start with the prose, not a title.`,
  },
} as const;
