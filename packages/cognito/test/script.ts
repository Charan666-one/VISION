/** Scripted COGNITO answers for tests (by schema name), about the revision-planner idea. */

const basis = { kind: "inference", note: "Follows from the requirements.", confidence: "medium", assumption_ids: [] };
const keysIn = (body: string, prefix: string) => [...new Set([...body.matchAll(new RegExp(`\\[(${prefix}-\\d+)\\]`, "g"))].map((m) => m[1]!))];

export const COGNITO_SCRIPT: Record<string, (body: string) => unknown> = {
  concepts: (body) => {
    const frs = keysIn(body, "FR");
    return {
      concepts: [
        { name: "Spaced repetition", explanation: "Reviewing a topic at growing intervals, so it is revisited just before it would be forgotten.", why_it_matters: "The plan decides when each topic comes back before the exam.", difficulty: "intermediate", required_by: [frs[0]!], basis },
        { name: "Constraint-based scheduling", explanation: "Fitting sessions into the hours available while respecting deadlines.", why_it_matters: "Plans must never exceed the student's daily hours.", difficulty: "intermediate", required_by: frs.slice(0, 2), basis },
        // No requirement needs it: dropped by the quality check.
        { name: "Blockchain", explanation: "A distributed ledger.", why_it_matters: "It does not.", difficulty: "advanced", required_by: ["FR-999"], basis },
      ],
      glossary: [
        { term: "Revision session", definition: "A block of time planned for studying one topic." },
        { term: "spaced repetition", definition: "Duplicate of a concept: dropped." },
      ],
    };
  },
  prerequisites: (body) => {
    const cpts = keysIn(body, "CPT");
    return {
      prerequisites: [
        { skill: "Web application development", required_level: "working", team_has_it: "yes", supporting_skill: null, learning_effort: { low: 20, likely: 40, high: 80 }, required_by: [keysIn(body, "FR")[0] ?? "FR-001"], basis },
        { skill: "Scheduling algorithms", required_level: "basic", team_has_it: "unknown", supporting_skill: null, learning_effort: { low: 10, likely: 6, high: 20 }, required_by: [cpts[1] ?? "CPT-002"], basis },
      ],
      section_7: { text: "The planner rests on spaced repetition (CPT\u2011001) and constraint-based scheduling.", mentions: ["CPT\u2011001", "CPT-002", "XYZ-9"] },
      section_8: { text: "Two skills matter; whether the team has them is not known yet.", mentions: ["PRQ-001"] },
    };
  },
};
