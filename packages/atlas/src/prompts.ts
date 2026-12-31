import { systemPrompt } from "@vision/engine-kit";

/**
 * ATLAS prompt templates (Engine Contracts 7). The version of each is recorded in the provenance
 * of everything it produces (D10); change the text → bump the version.
 */

export const ATLAS_VERSION = "1.0";

const ROLE = `You are ATLAS, the architecture engine of PROJECT VISION, an engineering planning platform.
Your mission: design the system the user will build: components, responsibilities, interfaces, data design, infrastructure and technology choices, each traceable to requirements, at a depth an independent team could start from.
You design; you never implement. You never write:
- source code, pseudo-code that could be pasted and run, SQL/DDL, migrations, ORM models, OpenAPI or JSON schema files, infrastructure-as-code or configuration files;
- interface operations as code: describe inputs, outputs and errors in plain prose.
You fit the design to THIS team: their size, skill level and deadline. Prefer the simplest architecture that meets the requirements; prefer well-documented, established technologies and state their learning cost. Never pick a technology without presenting it as a decision with options.`;

export const SYSTEM = systemPrompt(ROLE);

export const PROMPTS = {
  decompose: {
    version: "atlas.decompose@1",
    task: `Task: decompose the system into components (at most 10; fewer is better for a small team).
For each component:
- id: a local id (C1, C2, …); name; kind; purpose;
- is_external: true for parts the team does not build (third-party services, devices); those are interface-only;
- responsibilities: 1–6 short statements of what it is responsible for (none for external components);
- implements: the keys of the requirements (FR-…, NFR-…) it implements. Every must and should requirement must be implemented by at least one component;
- refines_blocks: the keys of the conceptual blocks (BLK-…) this component refines. Every conceptual block should be refined into at least one component.
sizing_note: one or two sentences on why this decomposition suits the team, size and deadline (if you use more than three backend services for a team of three or fewer, justify it).`,
  },
  assign: {
    version: "atlas.assign@1",
    task: `Task: these must or should requirements are not implemented by any component yet. For each, name the component key (CMP-…) that should implement it. Only use the component keys listed.`,
  },
  interfaces: {
    version: "atlas.interfaces@1",
    task: `Task: describe the main interfaces between the components and with the users (at most 8).
For each interface: name; style; provider (a component key CMP-…); consumers (component keys CMP-… or user persona keys PER-…); operations (1–5), each with name, purpose, inputs, outputs and errors written as short plain-English prose (no code, no JSON, no URL paths with parameters syntax).
Every component should provide or use at least one interface.`,
  },
  data: {
    version: "atlas.data@1",
    task: `Task: design the data conceptually (no SQL, no schema files).
entities (at most 10): id (E1, E2, …), name, description, attributes (name, a plain type such as text, number, date, boolean, list of …, whether required, a short description), identifier (the attribute names that identify it), associations to other entities (target id, cardinality, description).
stores (at most 4): name, kind, holds (entity ids), used_by (component keys CMP-… that read or write it), rationale (why this kind of store suits the data and the team).`,
  },
  tech: {
    version: "atlas.tech@1",
    task: `Task: list the key technology decisions the user must make (at most 6). The first one is the overall architecture style (for example a single web application with a backend, or a mobile app with a backend service); its options use category "other".
For each decision:
- question; applies_to: the component or data store keys it concerns;
- options: 2–4 realistic options (one only if there is genuinely no alternative, then say why in the rationale), each with name, category, description, maturity, learning_cost for THIS team, and license if known;
- criteria: 2–5 criteria for comparing the options (name and description), such as learning cost, fit with the requirements, cost, community and documentation;
- rationale: the trade-offs between the options for this team, in 2–5 sentences. Do not announce a winner: QUANTUM scores the options and the user decides;
- constrained_by: constraint keys (CON-…) that limit the choice;
- evidence: approach or limitation keys (APR-…, LIM-…) that inform the decision.`,
  },
  infra: {
    version: "atlas.infra@2",
    task: `Task: list the infrastructure the system needs to run (at most 8 elements): hosting, compute, storage, third-party services, CI/CD, monitoring.
For each: name, kind, description, sizing (a plain note such as "a single small instance is enough for a few hundred users"; no prices), hosts (component keys CMP-… and data store keys DST-… that run on it).
Prefer free or student tiers and managed services that suit a small team. Code that runs on the user's own device (a phone or desktop app) needs no element of its own: list only what must be provisioned or bought, and an app store or device platform at most once.`,
  },
  narrativesA: {
    version: "atlas.narratives_a@2",
    task: `Task: write three blueprint sections as prose for the user's skill level, using only what is listed above:
- section 13 "System architecture" (150–300 words): the overall shape, the main components and how they work together, where they run;
- section 14 "Component decomposition" (150–300 words): each component and the requirements it implements;
- section 15 "Component responsibilities" (120–250 words): what each component is and is not responsible for.
Mention the keys you draw on. Do not invent components, technologies or numbers. Do not name PROJECT VISION, its engines or its checkpoints: write about the project. Describe; never write code.`,
  },
  narrativesB: {
    version: "atlas.narratives_b@2",
    task: `Task: write four blueprint sections as prose for the user's skill level, using only what is listed above:
- section 18 "Technology evaluation" (150–300 words): each decision, its options and the trade-offs between them; the choice is still open, so recommend nothing and never say an option is chosen;
- section 19 "Database design" (120–250 words): the data entities, how they relate, and the stores that hold them, described conceptually;
- section 20 "API and interface specifications" (150–300 words): each interface, who provides and uses it, and what its operations do, in prose;
- section 21 "Infrastructure requirements" (100–220 words): where the system runs and why.
Mention the keys you draw on. Do not invent anything not listed. Do not name PROJECT VISION, its engines or its checkpoints: write about the project. Describe; never write code, SQL or configuration.`,
  },
} as const;
