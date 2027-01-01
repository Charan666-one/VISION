import { MARK_WORD, type Block, type BlueprintDocument, type Mark, type Table } from "./document";

/**
 * GitHub-flavoured Markdown (Blueprint Template 7): one file plus an images folder. Provenance
 * marks are words in brackets; each diagram is a Mermaid block, an image fallback link, and its
 * table. Pure.
 */

/** The image file of a diagram: "Figure 13.1" → "images/figure-13-1.png". */
export const imagePath = (diagramId: string) => `images/${diagramId.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+$/, "")}.png`;

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
const mark = (m: Mark | null) => (m ? `(${MARK_WORD[m]}) ` : "");
const cites = (ns: number[]) => (ns.length ? ` ${ns.map((n) => `[${n}]`).join("")}` : "");

function table(t: Table): string {
  const head = `| ${t.columns.map(cell).join(" | ")} |\n| ${t.columns.map(() => "---").join(" | ")} |`;
  const rows = t.rows.map((r) => `| ${r.cells.map((c, i) => `${i === 0 ? mark(r.mark) : ""}${cell(c)}${i === r.cells.length - 1 ? cites(r.cites) : ""}`).join(" | ")} |`);
  return `*${t.id}. ${t.caption}*\n\n${head}\n${rows.join("\n")}`;
}

const CALLOUT: Record<string, string> = { verdict: "Verdict", artefact: "Design artefact", gap: "Gap", na: "Not applicable", assumption: "Relies on an assumption", override: "Your choice differs from VISION's recommendation" };

function block(b: Block): string {
  switch (b.kind) {
    case "narrative": return `${mark(b.mark)}${b.text}`;
    case "paragraph": return b.text;
    case "subheading": return `#### ${b.number} ${b.title}`;
    case "bullets": return b.items.map((i) => `- ${i}`).join("\n");
    case "table": return table(b);
    case "figures": return b.items.map((f) => `- **${f.label}:** ${f.value}`).join("\n");
    case "callout": return `> **${CALLOUT[b.type]}.** ${b.text}`;
    case "entries": return b.items.map((e) => `**${mark(e.mark)}${e.title}** (${e.key})${cites(e.cites)}\n\n${e.fields.map((f) => `- *${f.label}:* ${f.value}`).join("\n")}`).join("\n\n");
    case "diagram": return `\`\`\`mermaid\n${b.mermaid}\n\`\`\`\n\n![${b.id}. ${b.caption}: ${b.description}](${imagePath(b.id)})\n\n*${b.id}. ${b.caption}.* ${b.description}\n\n${table(b.table)}`;
  }
}

export function documentMarkdown(doc: BlueprintDocument): string {
  const m = doc.meta;
  const out: string[] = [
    `# ${m.title}`,
    ...(m.oneLine ? [m.oneLine] : []),
    `*Engineering blueprint · Prepared with PROJECT VISION · ${m.author} · ${m.date} · version ${m.blueprintVersion}*`,
    "## Document control",
    [["Blueprint version", `${m.blueprintVersion} (model version ${m.modelVersion})`], ["Generated", m.date], ["Research current as of", m.researchAsOf ?? "—"], ["Variant", "Full blueprint"],
      ["Quality status", `${m.quality.passed} gates pass · ${m.quality.acknowledged} with findings to acknowledge · ${m.quality.failed} failing`], ["Template", doc.template]]
      .reduce((acc, [k, v]) => `${acc}\n| ${k} | ${cell(v!)} |`, "| Field | Value |\n| --- | --- |"),
    "## How to read this blueprint",
    ...doc.howToRead.map(block),
    "## Contents",
    doc.parts.map((p) => `- Part ${p.number} — ${p.title}\n${p.sections.map((s) => `  - ${s.number}. ${s.title}${s.na !== null ? " (not applicable)" : ""}`).join("\n")}`).join("\n")
      + `\n- References\n${doc.appendices.map((a) => `- Appendix ${a.letter}. ${a.title}`).join("\n")}`,
  ];
  for (const p of doc.parts) {
    out.push(`## Part ${p.number} — ${p.title}`);
    for (const s of p.sections) {
      out.push(`### ${s.number}. ${s.title}`);
      out.push(...s.blocks.map(block));
    }
  }
  out.push("## References", doc.references.length ? doc.references.map((r) => `${r.n}. [${r.n}] ${r.text}`).join("\n") : "No sources are cited.");
  for (const a of doc.appendices) out.push(`## Appendix ${a.letter}. ${a.title}`, ...a.blocks.map(block));
  return `${out.join("\n\n")}\n`;
}
