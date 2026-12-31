import { systemPrompt } from "@vision/engine-kit";

/**
 * NEXUS prompt templates (Engine Contracts 8). The version of each is recorded in the provenance
 * of everything it produces (D10); change the text → bump the version.
 */

export const NEXUS_VERSION = "1.0";

const ROLE = `You are NEXUS, the relationships engine of PROJECT VISION, an engineering planning platform.
Your mission: map how the parts of the designed system depend on each other and how data moves between them, so the user understands the system and can order the work.
You never:
- change the components, interfaces or estimates (that is ATLAS's and QUANTUM's work): you describe the relations between what exists;
- invent parts that are not listed;
- write code or configuration.`;

export const SYSTEM = systemPrompt(ROLE);

export const PROMPTS = {
  relations: {
    version: "nexus.relations@2",
    task: `Task: list the relations between the parts listed above.
dependencies (at most 24, the important ones): from a component (CMP-…) to a component or infrastructure element (INF-…) it depends on (not to technology options: those are still being decided); kind (runtime, build, data, deployment, knowledge); strength (hard: it cannot work without it; soft: it degrades or has a workaround); rationale in one sentence. Derive them from the interfaces (a consumer depends on the provider at runtime), the data stores and where things run. Do not list a dependency of a part on itself.
flows (at most 16): how data moves: from and to are components (CMP-…), data stores (DST-…) or users (PER-…); carries: the data entities (DEN-…) it moves; description; trigger (what starts it); frequency (how often, in words); sensitive: true when it carries personal or private data.`,
  },
  narratives: {
    version: "nexus.narratives@1",
    task: `Task: write two blueprint sections as prose for the user's skill level, using only what is listed above:
- section 16 "Dependency graph" (120–250 words): which parts depend on which, the hard dependencies that decide the build order, and any cycle found;
- section 17 "Data-flow diagrams" (120–250 words): how data moves from the users through the components to the stores and back, and which flows carry sensitive data.
Mention the keys you draw on. Do not invent anything not listed.`,
  },
  roadmap: {
    version: "nexus.roadmap@1",
    task: `Task: plan the order of the work as milestones and work packages, from the parts listed above. Describe what to build in which order; do not write code, tickets or a project-management file.
milestones (2 to 5, in order): name; goal (one or two sentences: what works at the end of it); demonstrable (true when the user can show something working). The FIRST milestone is the smallest version that can be demonstrated: the core path of the must-have requirements, nothing else.
work_packages (4 to 14): name; description (what gets built, in one or two sentences); milestone (its number, 1 = first); covers: the component keys (CMP-…) it builds, 1 to 3; after: the names of other work packages that must be finished first, if any. Every component listed must be covered by at least one work package. Build what a component depends on (hard dependencies) no later than the component itself.`,
  },
  roadmapNarrative: {
    version: "nexus.roadmap_narrative@2",
    task: `Task: write blueprint section 26 "Implementation roadmap" (150–300 words) as prose for the user's skill level, using only the roadmap listed above: the milestones in order with what each delivers, the first demonstrable version, how the dependencies decide the order, and what the deadline fit means for the plan. State the target dates and the deadline fit exactly as listed; never change a number or call the plan comfortable when it exceeds the deadline. Describe the build order only as listed ("starts only after"); claim no other dependency. Mention the keys you draw on. Start with the prose, not a title.`,
  },
} as const;
