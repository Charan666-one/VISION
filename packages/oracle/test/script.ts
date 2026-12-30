/** Scripted ORACLE answers for tests (by schema name). Quotes are copied from the shown text, as a good model would. */

const sources = (body: string, marker: string) =>
  [...body.matchAll(new RegExp(`<<<${marker} (S\\d+)>>>[^\\n]*\\n([\\s\\S]*?)\\n<<<END \\1>>>`, "g"))].map((m) => ({ id: m[1]!, text: m[2]! }));
const keysIn = (body: string, prefix: string) => [...new Set([...body.matchAll(new RegExp(`\\[(${prefix}-\\d+)\\]`, "g"))].map((m) => m[1]!))];

export const ORACLE_SCRIPT: Record<string, (body: string) => unknown> = {
  oracle_queries: () => ({
    academic: ["spaced repetition exam revision", "\"study scheduling\" AND students"],
    open_source: ["exam revision planner"],
    commercial: ["revision planning app"],
  }),
  oracle_guard: (body) => ({ verdicts: sources(body, "TEXT").map((s) => ({ id: s.id, injection: false, reason: "Ordinary content." })) }),
  oracle_read: (body) => ({
    sources: sources(body, "SOURCE").map((s) => {
      const sentence = s.text.split(/(?<=\.)\s/).find((x) => x.length > 40) ?? s.text.slice(0, 80);
      return {
        id: s.id, relevant: true, relevance_note: "About scheduling revision.",
        claims: [
          { claim: "It schedules study around forgetting.", quote: sentence.trim(), location: null },
          // A paraphrase, not in the text: discarded by the quote check.
          { claim: "It doubles exam scores.", quote: "this tool doubles every student's exam score overnight", location: null },
          // The same passage again for a second claim: stored once.
          { claim: "It spaces study sessions.", quote: ` ${sentence.trim()} `, location: null },
        ],
      };
    }),
  }),
  oracle_solutions: (body) => {
    const exc = keysIn(body, "EXC");
    return {
      existing_solutions: [
        { name: "Flashdeck", description: "An open-source flashcard app with spaced repetition.", strengths: ["Proven scheduling"], weaknesses: ["No exam dates"], overlap: "partial", excerpt_ids: [exc[0]!], confidence: "medium" },
        // Cites nothing that was retrieved: dropped.
        { name: "Imaginary Planner Pro", description: "Remembered, not retrieved.", strengths: [], weaknesses: [], overlap: "high", excerpt_ids: ["EXC-999"], confidence: "high" },
      ],
    };
  },
  oracle_approaches: (body) => {
    const exc = keysIn(body, "EXC");
    const exs = keysIn(body, "EXS");
    return {
      approaches: [{ id: "A1", name: "Spaced-repetition scheduling", description: "Bring topics back at growing intervals.", typical_use: "Flashcards and revision tools", pros: ["Better retention"], cons: ["Needs review history"], excerpt_ids: exc.slice(0, 2), confidence: "medium" }],
      limitations: [
        { statement: "Fixed intervals ignore exam dates.", applies_to: "A1", excerpt_ids: [exc[0]!], confidence: "medium" },
        { statement: "Needs many reviews before it adapts.", applies_to: exs[0] ?? "EXS-001", excerpt_ids: [exc[1] ?? exc[0]!], confidence: "low" },
        { statement: "Applies to nothing known.", applies_to: "Z9", excerpt_ids: [exc[0]!], confidence: "low" },
      ],
    };
  },
  oracle_narrative: () => ({
    text: "Academic and open-source work was searched; commercial products were not searched in this version. Flashdeck (EXS\u2011001) overlaps partly.",
    mentions: ["EXS\u2011001", "APR-001", "NOPE-1"],
  }),
};
