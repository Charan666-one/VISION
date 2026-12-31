/** Scripted EVOLVE answers for tests, built from the prompt text as a model would, with mistakes code must catch. */

const keys = (body: string, prefix: string) => [...new Set([...body.matchAll(new RegExp(`\\[(${prefix}-\\d+)\\]`, "g"))].map((m) => m[1]!))];

/** The first decision with two options, and an option that is not its current one. */
function openDecision(body: string) {
  for (const line of body.matchAll(/\[(DEC-\d+)\] ([^\n]*)/g)) {
    const options = [...line[2]!.matchAll(/(TEC-\d+) /g)].map((m) => m[1]!);
    const current = line[2]!.match(/(?:Chosen|Recommended): (TEC-\d+)/g)?.at(-1)?.split(": ")[1] ?? null;
    if (options.length > 1) return { decision: line[1]!, current, other: options.find((o) => o !== current)! };
  }
  return null;
}

const nul = { decision: null, option: null, component: null, name: null, effort_low: null, effort_likely: null, effort_high: null };

export const EVOLVE_SCRIPT: Record<string, (body: string) => unknown> = {
  evolve_variant: (body) => {
    const d = openDecision(body)!;
    const cmp = keys(body, "CMP");
    return {
      found: true,
      no_variant_reason: null,
      name: "Mobile-first with an embedded database",
      description: "A phone app keeps the plan on the device and syncs later; there is no separate web front end.",
      tradeoffs: ["Works offline, but the team must learn mobile development.", "No server to run, but syncing between devices is harder."],
      changes: [
        { ...nul, kind: "choose", decision: d.decision, option: d.other, note: "Choose the other option." },
        // Not one of the decision's options, and today's option again: both dropped by code.
        { ...nul, kind: "choose", decision: d.decision, option: "TEC-999", note: "Unknown option." },
        { ...nul, kind: "choose", decision: d.decision, option: d.current, note: "Same as today." },
        { ...nul, kind: "remove", component: cmp[0]!, note: "The phone app replaces the web screens." },
        { ...nul, kind: "change", component: "CMP-999", note: "Unknown component: dropped." },
        // Given high-first: code sorts the three points.
        { ...nul, kind: "add", name: "Mobile app", note: "Screens and local storage on the phone.", effort_low: 120, effort_likely: 80, effort_high: 60 },
      ],
    };
  },
  evolve_enhancements: (body) => {
    const cmp = keys(body, "CMP");
    const fr = keys(body, "FR");
    return {
      enhancements: [
        { title: "Exam countdown", description: "Shows the days left per exam on the plan screen.", category: "ux", scope: "must", touches: [cmp[0]!, "CMP-999"], effort_low: 4, effort_likely: 6, effort_high: 10 },
        { title: "Shared study groups", description: "Lets friends see each other's progress.", category: "feature", scope: "later", touches: [cmp[1]!, fr[0]!], effort_low: 60, effort_likely: 90, effort_high: 150 },
        { title: "exam countdown", description: "Duplicate title: dropped.", category: "ux", scope: "stretch", touches: [], effort_low: 1, effort_likely: 1, effort_high: 1 },
      ],
    };
  },
  evolve_summaries: (body) => ({
    summaries: [...keys(body, "VAR"), ...keys(body, "ENH"), "ENH-999"].map((subject) => ({ subject, summary: `What ${subject} changes, with the effort as computed.` })),
    sections: [24, 25].map((section) => ({ section, text: `Section ${section} as prose.`, mentions: [...keys(body, "VAR"), ...keys(body, "ENH")].slice(0, 2) })),
  }),
};
