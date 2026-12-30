/** Scripted VERITAS and QUANTUM answers for tests (by schema name), built from the prompt text as a model would. */

const keys = (body: string, prefix: string) => [...new Set([...body.matchAll(new RegExp(`\\[(${prefix}-\\d+)\\]`, "g"))].map((m) => m[1]!))];

export const VALIDATE_SCRIPT: Record<string, (body: string) => unknown> = {
  veritas_check_claims: (body) => {
    const ids = [...body.matchAll(/^C(\d+)\. /gm)].map((m) => `C${m[1]}`);
    // The first claim is judged unsupported; the others supported.
    return { claims: ids.map((id, i) => ({ id, supported: i === 0 ? "no" : "yes", note: i === 0 ? "The quote is about something else." : "The quote states it." })) };
  },
  veritas_pass1a: (body) => {
    const asm = keys(body, "ASM");
    const exc = keys(body, "EXC");
    return {
      assumptions: [
        { key: asm[0]!, status: "validated", note: `Supported by ${exc[0]}.` },
        { key: "ASM-999", status: "invalidated", note: "Unknown key: ignored." },
      ],
      findings: [
        { dimension: "technical", finding: "Scheduling with spaced repetition is well understood.", effect: "supports", excerpt_ids: [exc[0]!, "EXC-999"], confidence: "high" },
        { dimension: "data", finding: "Only the student's own topics are needed.", effect: "supports", excerpt_ids: [], confidence: "medium" },
        { dimension: "skill", finding: "The scheduling algorithm needs skills the team has not listed.", effect: "blocker", excerpt_ids: [], confidence: "medium" },
        { dimension: "cost", finding: "Free hosting tiers are enough.", effect: "supports", excerpt_ids: [], confidence: "low" },
        // legal_ethical is left out: code records it as not assessed.
      ],
    };
  },
  veritas_pass1b: (body) => {
    const asm = keys(body, "ASM");
    const exs = keys(body, "EXS");
    return {
      differentiation: [
        { statement: "Plans around exam dates rather than open-ended decks.", compared_to: exs.slice(0, 1), strength: "moderate", excerpt_ids: [] },
        { statement: "Compared with nothing known.", compared_to: ["EXS-999"], strength: "strong", excerpt_ids: [] },
      ],
      risks: [
        { statement: "The scheduling logic takes longer than planned.", category: "schedule", mitigation: "Start with fixed intervals.", contingency: null, affects: [asm[0]!], confidence: "medium" },
        { statement: "Students do not keep their topic list up to date.", category: "other", mitigation: "Ask for a weekly review.", contingency: "Fall back to reminders.", affects: [], confidence: "low" },
      ],
    };
  },
  quantum_validate: (body) => ({
    // Out of order on purpose: code sorts the three points.
    effort: { low: 200, likely: 120, high: 80 },
    assumptions: ["Existing calendar libraries are reused.", "Testing is manual plus a few unit tests."],
    basis: "By analogy with similar student projects.",
    confidence: "low",
    risks: keys(body, "RSK").map((k, i) => ({ key: k, likelihood: i === 0 ? 4 : 2, impact: i === 0 ? 4 : 3, justification: "Scripted." })),
  }),
  veritas_verdict: (body) => {
    const options = /Verdict options you may choose: ([a-z_, ]+)\./.exec(body)![1]!.split(", ");
    const fea = keys(body, "FEA");
    return {
      time_finding: { finding: "The hours look fine.", effect: "supports" },
      // Asks for "proceed" when offered, so the tests show code enforcing the rules.
      verdict: options.includes("proceed") ? "proceed" : options[0],
      reasoning: `Skill is the deciding concern (${fea[2] ?? fea[0]}). Confidence is medium.`,
      required_changes: ["Learn the scheduling basics before building."],
      rests_on: [...fea.slice(0, 3), "NOPE-001"],
      confidence: "medium",
    };
  },
  veritas_narratives: (body) => ({
    sections: [10, 11, 12].map((section) => ({ section, text: `Section ${section} from the validation (${keys(body, "VRD")[0] ?? "no verdict"}).`, mentions: [...keys(body, "VRD"), "NOPE-002"] })),
  }),
};
