/** Scripted Finalize answers for tests, built from the prompt text as a model would, with mistakes code must catch. */

const keys = (body: string, prefix: string) => [...new Set([...body.matchAll(new RegExp(`\\[(${prefix}-\\d+)\\]`, "g"))].map((m) => m[1]!))];
const block = (body: string, title: string) => body.split(`${title}`)[1]?.split("\n\n")[0] ?? "";

export const FINALIZE_SCRIPT: Record<string, (body: string) => unknown> = {
  nexus_roadmap: (body) => {
    const cmp = keys(block(body, "Components the team builds"), "CMP");
    return {
      milestones: [
        // The first one is marked not demonstrable: code makes it so (D7).
        { name: "Minimum planner", goal: "A student enters exams and gets a timetable.", demonstrable: false },
        { name: "Reminders", goal: "Reminders arrive on time.", demonstrable: true },
        { name: "Polish", goal: "Left empty: dropped by code.", demonstrable: true },
      ],
      work_packages: [
        { name: "Core screens", description: "The screens to enter exams and see the plan.", milestone: 1, covers: [cmp[0]!, "CMP-999"], after: [] },
        // Builds what Core screens needs, but in a later milestone: code pulls it earlier (G5).
        { name: "Planning logic", description: "The scheduling rules.", milestone: 2, covers: [cmp[1]!], after: ["Core screens"] },
        { name: "Core screens", description: "Duplicate name: dropped.", milestone: 2, covers: [cmp[0]!], after: [] },
        ...(cmp[2] ? [{ name: "Reminders", description: "The reminder delivery.", milestone: 2, covers: [cmp[2]], after: ["Core screens"] }] : []),
        { name: "Nothing known", description: "Covers no known component: dropped.", milestone: 2, covers: ["CMP-998"], after: [] },
        // The remaining components are left out: code adds a work package for each.
      ],
    };
  },
  nexus_roadmap_narrative: (body) => ({ text: "The roadmap as prose. It is comfortable.", mentions: [...keys(body, "MLS"), ...keys(body, "WP")] }),

  veritas_tests: (body) => {
    const must = [...body.matchAll(/\[((?:FR|NFR)-\d+)\] \(must/g)].map((m) => m[1]!);
    const ifc = keys(body, "IFC");
    return {
      tests: [
        { level: "acceptance", description: "A student builds a plan from three exams.", method: "Scripted walkthrough with sample exams.", exit_criterion: "The plan lists every topic before its exam.", verifies: [...must.slice(1), ...ifc.slice(0, 1)] },
        // The first must-have requirement is left out: code asks once more (G10).
        { level: "integration", description: "The app and the planning service agree on the plan format.", method: "Contract test on the interface.", exit_criterion: "Every field round-trips.", verifies: [...ifc.slice(0, 1), "FR-999"] },
        // Verifies only an unknown key: dropped.
        { level: "unit", description: "Unknown target.", method: "None.", exit_criterion: "None.", verifies: ["FR-998"] },
        // Duplicate description: dropped. Unknown level: mapped.
        { level: "smoke", description: "A student builds a plan from three exams.", method: "Again.", exit_criterion: "Again.", verifies: ifc.slice(0, 1) },
      ],
      mitigations: [],
    };
  },
  veritas_cover: (body) => ({
    tests: keys(block(body, "Requirements not yet verified:"), "(?:FR|NFR)").map((k) => ({
      level: "system", description: `Checks ${k} end to end.`, method: "Manual test against the acceptance criteria.", exit_criterion: "All acceptance criteria pass.", verifies: [k],
    })),
  }),
  veritas_final_narratives: (body) => ({
    // §23 repeats its title on the first line: code drops it.
    sections: [23, 27].map((section) => ({ section, text: `${section === 23 ? "Section 23: Risk Analysis\n\n" : ""}Section ${section} as prose.`, mentions: [...keys(body, "RSK").slice(0, 2), ...keys(body, "TST").slice(0, 2)] })),
  }),

  cognito_refresh: (body) => {
    const open = keys(block(body, "Not covered yet (chosen technologies):"), "TEC");
    return {
      prerequisites: open.length ? [
        { skill: "Working with the chosen framework", required_level: "working", team_has_it: "yes", supporting_skill: "Nonexistent skill", learning_effort: { low: 20, likely: 10, high: 30 }, for_technology: open[0]! },
        { skill: "Working with the chosen framework", required_level: "working", team_has_it: "no", supporting_skill: null, learning_effort: { low: 1, likely: 1, high: 1 }, for_technology: open[0]! },
        { skill: "Something for an unknown option", required_level: "basic", team_has_it: "unknown", supporting_skill: null, learning_effort: { low: 1, likely: 1, high: 1 }, for_technology: "TEC-999" },
      ] : [],
      section_8: open.length ? { text: "Section 8, refreshed.", mentions: keys(body, "PRQ").slice(0, 2) } : null,
    };
  },
  overview: (body) => ({ text: "The project overview, rewritten from the finished blueprint.", mentions: [...keys(body, "MLS").slice(0, 1), ...keys(body, "VRD")] }),
};
