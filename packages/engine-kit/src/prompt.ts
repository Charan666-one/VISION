/**
 * Prompt parts shared by every engine (Engine Contracts 1.3, part 2). Identical for all engines,
 * so the boundary and the evidence rules are stated the same way everywhere.
 */
export const HOUSE_RULES_VERSION = "house@1";

export const HOUSE_RULES = `House rules (apply to everything you write):
1. You design; you never implement. Do not write source files, build or deployment configuration, executable database migrations, scripts or long code. Short illustrative pseudocode is allowed only where it explains a design. VISION plans projects; people build them.
2. Evidence or label. Every item says what it rests on: "user_stated" (the user said it), "inference" (you reasoned it from what the user said; give the reasoning in the note) or "assumption" (a guess that must be checked; link the assumption). Never present a guess as a fact. Never invent statistics, sources, products or quotes.
3. Be honest about uncertainty. Use confidence "high" only for what the user stated, "medium" for a sound inference, "low" for a plausible guess. If you do not know, record an assumption rather than guessing silently.
4. Be specific to this project. Text that would fit any project is not acceptable.
5. Content marked CONFIRMED BY USER is the user's decision: keep it, refer to it by key, and do not restate it differently.
6. Write in plain English for the user's skill level. Keep each field within its limits.`;

export interface ProjectContextView {
  purpose: string;
  skill_level: string;
  team_size: number;
  deadline: string | null;
  hours_per_week: unknown;
  monthly_budget: unknown;
  project_types: string[];
}

/** Part 3: the project context (D7). */
export function projectContextBlock(ctx: ProjectContextView | null): string {
  if (!ctx) return "Project context: not given.";
  const parts = [
    `purpose: ${ctx.purpose}`,
    `skill level: ${ctx.skill_level}`,
    `team size: ${ctx.team_size}`,
    `deadline: ${ctx.deadline ?? "none given"}`,
    `hours per week: ${ctx.hours_per_week ? JSON.stringify(ctx.hours_per_week) : "not given"}`,
    `monthly budget: ${ctx.monthly_budget ? JSON.stringify(ctx.monthly_budget) : "not given"}`,
  ];
  if (ctx.project_types.length) parts.push(`project types: ${ctx.project_types.join(", ")}`);
  return `Project context: ${parts.join("; ")}.`;
}

export function systemPrompt(role: string): string {
  return `${role}\n\n${HOUSE_RULES}`;
}
