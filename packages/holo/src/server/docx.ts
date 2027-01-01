import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table as DocxTable,
  TableCell,
  TableOfContents,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx";
import { MARK_SYMBOL, type Block, type BlueprintDocument, type Mark, type Table } from "../document";
import type { DrawnDiagram } from "./browser";

/**
 * DOCX (Blueprint Template 7): Word heading styles (Heading 1 = Part, 2 = section, 3 = sub-block)
 * so the contents table updates in Word; numbered captions; diagrams as print-resolution images
 * with alt text, each followed by its table; table header rows repeat on every page.
 */

const CALLOUT: Record<string, string> = { verdict: "Verdict", artefact: "Design artefact", gap: "Gap", na: "Not applicable", assumption: "Relies on an assumption", override: "Your choice differs from VISION's recommendation" };
const FONT = "Calibri";
const MONO = "Consolas";
const MUTED = "4A5568";

const run = (text: string, o: { bold?: boolean; italics?: boolean; color?: string; size?: number; font?: string } = {}) => new TextRun({ text, font: o.font ?? FONT, bold: o.bold, italics: o.italics, color: o.color, size: o.size });
const markRun = (m: Mark | null) => (m ? [run(`${MARK_SYMBOL[m]} `, { color: m === "inferred" ? "5A4FD6" : m === "confirmed" ? "1D7A52" : m === "uncertain" ? "A15C00" : "141A24" })] : []);
const citeRun = (ns: number[]) => (ns.length ? [run(` ${ns.map((n) => `[${n}]`).join("")}`, { color: "1660A8", size: 16 })] : []);
const caption = (label: string, text: string) => new Paragraph({ style: "Caption", keepNext: true, children: [run(`${label} `, { bold: true, color: MUTED, size: 17 }), run(text, { color: MUTED, size: 17 })] });

function table(t: Table): (Paragraph | DocxTable)[] {
  const size = t.artefact ? 15 : 16;
  const font = t.artefact ? MONO : FONT;
  const border = { style: BorderStyle.SINGLE, size: 2, color: "D5DBE4" };
  const borders = { top: border, bottom: border, left: border, right: border };
  const head = new TableRow({ tableHeader: true, children: t.columns.map((c) => new TableCell({ borders, shading: { type: ShadingType.CLEAR, fill: "EEF1F6", color: "auto" }, children: [new Paragraph({ children: [run(c, { bold: true, size })] })] })) });
  const rows = t.rows.map((r) => new TableRow({ cantSplit: true, children: r.cells.map((c, i) => new TableCell({ borders, shading: r.highlight ? { type: ShadingType.CLEAR, fill: "FFF5E6", color: "auto" } : undefined,
    children: [new Paragraph({ children: [...(i === 0 ? markRun(r.mark) : []), run(c, { size, font }), ...(i === r.cells.length - 1 ? citeRun(r.cites) : [])] })] })) }));
  return [caption(t.id, t.caption), new DocxTable({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [head, ...rows] }), new Paragraph({ children: [] })];
}

/** Narrative text: paragraphs and "- " lists. */
function prose(text: string, first: ParagraphChild[] = []): Paragraph[] {
  const out: Paragraph[] = [];
  text.split(/\n{2,}/).forEach((p, i) => {
    const lines = p.split("\n");
    if (lines.every((l) => /^\s*[-•] /.test(l))) for (const l of lines) out.push(new Paragraph({ bullet: { level: 0 }, children: [run(l.replace(/^\s*[-•] /, ""))] }));
    else out.push(new Paragraph({ spacing: { after: 120 }, children: [...(i === 0 ? first : []), ...lines.flatMap((l, j) => (j ? [new TextRun({ break: 1 }), run(l)] : [run(l)]))] }));
  });
  return out;
}

function block(b: Block, drawn: ReadonlyMap<string, DrawnDiagram>): (Paragraph | DocxTable)[] {
  switch (b.kind) {
    case "narrative": return prose(b.text, markRun(b.mark));
    case "paragraph": return [new Paragraph({ spacing: { after: 120 }, children: [run(b.text)] })];
    case "subheading": return [new Paragraph({ heading: HeadingLevel.HEADING_3, children: [run(`${b.number} ${b.title}`)] })];
    case "bullets": return b.items.map((i) => new Paragraph({ bullet: { level: 0 }, children: [run(i)] }));
    case "table": return table(b);
    case "figures": return [new Paragraph({ spacing: { after: 160 }, children: b.items.flatMap((f, i) => [...(i ? [run("   ·   ", { color: MUTED })] : []), run(`${f.label}: `, { color: MUTED }), run(f.value, { bold: true })]) })];
    case "callout": return [new Paragraph({ spacing: { after: 160 }, shading: { type: ShadingType.CLEAR, fill: b.type === "gap" ? "FFF7EB" : b.type === "verdict" ? "EEF8F3" : b.type === "artefact" ? "F3F2FD" : "F4F6FA", color: "auto" },
      border: { left: { style: BorderStyle.SINGLE, size: 18, color: b.type === "gap" ? "A15C00" : b.type === "verdict" ? "1D7A52" : b.type === "artefact" ? "5A4FD6" : "8A96A8", space: 6 } },
      children: [run(`${CALLOUT[b.type]}. `, { bold: true }), run(b.text)] })];
    case "entries": return b.items.flatMap((e) => [
      new Paragraph({ keepNext: true, spacing: { before: 120 }, children: [...markRun(e.mark), run(e.title, { bold: true }), run(`  ${e.key}`, { font: MONO, color: MUTED, size: 17 }), ...citeRun(e.cites)] }),
      ...e.fields.map((f) => new Paragraph({ indent: { left: 240 }, children: [run(`${f.label}: `, { color: MUTED }), run(f.value)] })),
    ]);
    case "diagram": {
      const d = drawn.get(b.id);
      const out: (Paragraph | DocxTable)[] = [];
      if (d && d.png.length) {
        // Fit the page width (about 16 cm) and keep the aspect ratio.
        const maxW = 600;
        const scale = Math.min(1, maxW / d.width);
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, children: [new ImageRun({ type: "png", data: d.png, transformation: { width: Math.round(d.width * scale), height: Math.round(d.height * scale) },
          altText: { name: b.id, title: b.caption, description: `${b.caption}. ${b.description} The same content follows as a table.` } })] }));
      } else out.push(new Paragraph({ children: [run(b.mermaid, { font: MONO, size: 15 })] }));
      out.push(caption(b.id, `${b.caption}. ${b.description} The same content follows as a table.`));
      return [...out, ...table(b.table)];
    }
  }
}

export async function documentDocx(doc: BlueprintDocument, drawn: ReadonlyMap<string, DrawnDiagram>): Promise<Buffer> {
  const m = doc.meta;
  const body: (Paragraph | DocxTable | TableOfContents)[] = [];
  const blocks = (bs: Block[]) => bs.flatMap((b) => block(b, drawn));
  // Cover.
  body.push(new Paragraph({ spacing: { before: 2400 }, children: [run("ENGINEERING BLUEPRINT", { color: MUTED, size: 18, font: MONO })] }));
  body.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [run(m.title, { size: 56, bold: true })] }));
  if (m.oneLine) body.push(new Paragraph({ spacing: { after: 2400 }, children: [run(m.oneLine, { size: 26, color: "2D3748" })] }));
  body.push(new Paragraph({ children: [run(`Prepared with PROJECT VISION · ${m.author} · ${m.date} · version ${m.blueprintVersion}`, { color: MUTED, size: 18 })] }));
  // Document control and how to read.
  body.push(new Paragraph({ pageBreakBefore: true, spacing: { after: 160 }, children: [run("Document control", { bold: true, size: 30 })] }));
  body.push(...table({ kind: "table", id: "Document control", caption: "", columns: ["Field", "Value"], rows: ([
    ["Blueprint version", `${m.blueprintVersion} (model version ${m.modelVersion})`], ["Generated", m.date], ["Research current as of", m.researchAsOf ?? "—"], ["Variant", "Full blueprint"],
    ["Quality status", `${m.quality.passed} gates pass · ${m.quality.acknowledged} with findings to acknowledge · ${m.quality.failed} failing`], ["Template", doc.template],
  ]).map((cells) => ({ key: null, mark: null, cites: [], cells })) }).slice(1));
  body.push(new Paragraph({ spacing: { before: 240, after: 160 }, children: [run("How to read this blueprint", { bold: true, size: 30 })] }));
  body.push(...blocks(doc.howToRead));
  body.push(new Paragraph({ pageBreakBefore: true, spacing: { after: 160 }, children: [run("Contents", { bold: true, size: 30 })] }));
  body.push(new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-2",
    contentChildren: doc.parts.flatMap((p) => [new Paragraph({ children: [run(`Part ${p.number} — ${p.title}`, { bold: true })] }), ...p.sections.map((s) => new Paragraph({ indent: { left: 240 }, children: [run(`${s.number}. ${s.title}`)] }))]) }));
  for (const p of doc.parts) {
    body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [run(`Part ${p.number} — ${p.title}`)] }));
    for (const s of p.sections) {
      body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [run(`${s.number}. ${s.title}`)] }));
      body.push(...blocks(s.blocks));
    }
  }
  body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [run("References")] }));
  if (doc.references.length) for (const r of doc.references) body.push(new Paragraph({ spacing: { after: 80 }, children: [run(`[${r.n}] ${r.text}`, { size: 18 })] }));
  else body.push(new Paragraph({ children: [run("No sources are cited.")] }));
  for (const a of doc.appendices) {
    body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [run(`Appendix ${a.letter}. ${a.title}`)] }));
    body.push(...blocks(a.blocks));
  }
  const small = { size: 16, color: MUTED };
  const d = new Document({
    title: `${m.title} — engineering blueprint`,
    creator: "PROJECT VISION",
    description: "Engineering blueprint prepared with PROJECT VISION",
    features: { updateFields: true },
    styles: {
      default: { document: { run: { font: FONT, size: 20 } } },
      paragraphStyles: [{ id: "Caption", name: "Caption", basedOn: "Normal", next: "Normal", run: { size: 17, color: MUTED }, paragraph: { spacing: { before: 120, after: 80 } } }],
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1247, bottom: 1134, left: 1021, right: 1021 } } },
      headers: { default: new Header({ children: [new Paragraph({ children: [run(`${m.title} · engineering blueprint · version ${m.blueprintVersion}`, small)] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [run("Page ", small), new TextRun({ children: [PageNumber.CURRENT], ...small }), run(" of ", small), new TextRun({ children: [PageNumber.TOTAL_PAGES], ...small })] })] }) },
      children: body,
    }],
  });
  return Packer.toBuffer(d);
}
