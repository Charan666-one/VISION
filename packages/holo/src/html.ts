import { MARK_LABEL, MARK_SYMBOL, type Block, type BlueprintDocument, type Mark, type Row, type Table } from "./document";

/**
 * The print HTML of a blueprint: the source of the PDF (Blueprint Template 7). Pure: diagrams
 * come in as SVG already drawn (or are shown as their Mermaid text when not). Light and plain
 * on purpose: it is a document for paper and for supervisors, not the app's dark workspace.
 */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const markHtml = (m: Mark | null) => (m ? `<span class="mark mark-${m}" title="${MARK_LABEL[m]}" aria-label="${MARK_LABEL[m]}">${MARK_SYMBOL[m]}</span>` : "");
const citesHtml = (ns: number[]) => (ns.length ? ` <span class="cite">${ns.map((n) => `<a href="#ref-${n}">[${n}]</a>`).join("")}</span>` : "");
/** Narrative text: paragraphs and "- " lists, nothing else is interpreted. */
export function proseHtml(text: string): string {
  return text.split(/\n{2,}/).map((p) => {
    const lines = p.split("\n");
    if (lines.every((l) => /^\s*[-•] /.test(l))) return `<ul>${lines.map((l) => `<li>${esc(l.replace(/^\s*[-•] /, ""))}</li>`).join("")}</ul>`;
    return `<p>${esc(p).replace(/\n/g, "<br>")}</p>`;
  }).join("");
}

function tableHtml(t: Table): string {
  const anyMark = t.rows.some((r) => r.mark);
  const cell = (r: Row, c: string, i: number) => `<td${KEYLIKE.test(c) || (i === 0 && r.mark && c.length <= 14) ? ' class="nowrap"' : ""}>${i === 0 ? `${markHtml(r.mark)}${r.mark ? " " : ""}` : ""}${esc(c)}${i === r.cells.length - 1 ? citesHtml(r.cites) : ""}</td>`;
  return `<figure class="table${t.artefact ? " artefact" : ""}${t.rows.length <= 12 ? " short" : ""}"><figcaption><span class="num">${esc(t.id)}</span> ${esc(t.caption)}</figcaption>
<table><thead><tr>${t.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>
${t.rows.map((r) => `<tr${r.highlight ? ' class="hl"' : ""}>${r.cells.map((c, i) => cell(r, c, i)).join("")}</tr>`).join("\n")}
</tbody></table>${anyMark ? "" : ""}</figure>`;
}

/** Entity keys and short key-like cells never break across lines ("CMP-\n001"). */
const KEYLIKE = /^\s*[A-Z]{2,4}-\d{3}\s*$/;

const CALLOUT_TITLE: Record<string, string> = { verdict: "Verdict", artefact: "Design artefact", gap: "Gap", na: "Not applicable", assumption: "Relies on an assumption", override: "Your choice differs from VISION's recommendation" };

/** A drawn diagram: its SVG, and whether it prints on its own landscape page. */
export type DrawnSvg = { svg: string; landscape: boolean };

export function blockHtml(b: Block, svg: ReadonlyMap<string, DrawnSvg>): string {
  switch (b.kind) {
    case "narrative": return `<div class="narrative">${markHtml(b.mark)}${proseHtml(b.text)}</div>`;
    case "paragraph": return `<p>${esc(b.text)}</p>`;
    case "subheading": return `<h4><span class="num">${esc(b.number)}</span> ${esc(b.title)}</h4>`;
    case "bullets": return `<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
    case "table": return tableHtml(b);
    case "figures": return `<dl class="figures">${b.items.map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join("")}</dl>`;
    case "callout": return `<aside class="callout callout-${b.type}" role="note"><strong>${CALLOUT_TITLE[b.type]}.</strong> ${esc(b.text)}</aside>`;
    case "entries": return b.items.map((e) => `<div class="entry"><h5>${markHtml(e.mark)} ${esc(e.title)} <span class="key">${esc(e.key)}</span>${citesHtml(e.cites)}</h5><dl>${e.fields.map((f) => `<dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd>`).join("")}</dl></div>`).join("");
    case "diagram": {
      const drawn = svg.get(b.id);
      const pic = drawn?.svg;
      return `<figure class="diagram${drawn?.landscape ? " landscape" : ""}" role="img" aria-label="${esc(`${b.caption}. ${b.description}`)}">${pic ?? `<pre class="mermaid-src">${esc(b.mermaid)}</pre>`}
<figcaption><span class="num">${esc(b.id)}</span> ${esc(b.caption)}. ${esc(b.description)} The same content follows as a table.</figcaption></figure>${tableHtml(b.table)}`;
    }
  }
}

const CSS = `
@page { size: A4; margin: 22mm 18mm 20mm 18mm; }
* { box-sizing: border-box; }
body { font-family: "Inter", "Helvetica Neue", "Liberation Sans", "DejaVu Sans", Arial, sans-serif; color: #141a24; font-size: 10pt; line-height: 1.45; margin: 0; }
h1, h2, h3, h4, h5 { font-family: "Manrope", "Inter", "DejaVu Sans", sans-serif; color: #0b1220; line-height: 1.2; break-after: avoid; }
h1 { font-size: 26pt; margin: 0 0 6mm; letter-spacing: -0.01em; }
h2.part { font-size: 18pt; margin: 0 0 8mm; padding-top: 4mm; border-top: 2px solid #0b1220; break-before: page; }
h3.section { font-size: 14pt; margin: 9mm 0 3mm; }
h4 { font-size: 11pt; margin: 5mm 0 2mm; }
h5 { font-size: 10pt; margin: 0 0 1.5mm; }
.num { font-family: "Geist Mono", "DejaVu Sans Mono", monospace; color: #4a5568; font-weight: 500; margin-right: 1.5mm; }
.key { font-family: "Geist Mono", "DejaVu Sans Mono", monospace; font-size: 8.5pt; color: #4a5568; font-weight: 400; }
p { margin: 0 0 2.5mm; }
ul { margin: 0 0 3mm; padding-left: 5mm; }
.narrative { margin: 0 0 4mm; }
.narrative > .mark { float: left; margin: 0.5mm 2mm 0 0; }
.mark { font-size: 9pt; }
.mark-inferred { color: #5a4fd6; } .mark-user { color: #0b1220; } .mark-confirmed { color: #1d7a52; } .mark-uncertain { color: #a15c00; }
.cite a { color: #1660a8; text-decoration: none; font-size: 8pt; }
figure { margin: 0 0 5mm; }
figcaption { font-size: 8.5pt; color: #4a5568; margin: 0 0 1.5mm; }
figure.diagram figcaption { margin-top: 2mm; }
figure.diagram svg { max-width: 100%; max-height: 228mm; width: auto; height: auto; display: block; margin: 0 auto; }
figure.diagram { break-inside: avoid; }
@page wide { size: A4 landscape; margin: 16mm 18mm 16mm 18mm; }
figure.diagram.landscape { page: wide; break-before: page; break-after: page; }
figure.diagram.landscape svg { max-height: 150mm; }
.mermaid-src { font-size: 8pt; background: #f4f6fa; padding: 3mm; white-space: pre-wrap; }
table { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th { text-align: left; font-weight: 600; background: #eef1f6; border-bottom: 1px solid #c8d0dc; padding: 1.5mm 2mm; vertical-align: bottom; }
td { border-bottom: 1px solid #e3e7ee; padding: 1.5mm 2mm; vertical-align: top; }
tr.hl td { background: #fff5e6; }
td.nowrap { white-space: nowrap; }
figure.short { break-inside: avoid; }
.artefact table { font-family: "Geist Mono", "DejaVu Sans Mono", monospace; font-size: 8pt; }
.figures { display: flex; flex-wrap: wrap; gap: 3mm 8mm; margin: 0 0 5mm; }
.figures div { min-width: 28mm; } .figures dt { font-size: 8pt; color: #4a5568; } .figures dd { margin: 0; font-size: 12pt; font-weight: 600; font-family: "Manrope", "Inter", sans-serif; }
.callout { border-left: 3px solid #8a96a8; background: #f4f6fa; padding: 2.5mm 3.5mm; margin: 0 0 4mm; font-size: 9pt; break-inside: avoid; }
.callout-verdict { border-color: #1d7a52; background: #eef8f3; } .callout-gap { border-color: #a15c00; background: #fff7eb; }
.callout-artefact { border-color: #5a4fd6; background: #f3f2fd; } .callout-override { border-color: #a15c00; }
.entry { border-top: 1px solid #e3e7ee; padding: 2.5mm 0; break-inside: avoid; }
.entry dl { display: grid; grid-template-columns: 34mm 1fr; gap: 1mm 4mm; margin: 0; font-size: 9pt; }
.entry dt { color: #4a5568; } .entry dd { margin: 0; }
.cover { height: 250mm; display: flex; flex-direction: column; justify-content: space-between; }
.cover .eyebrow { font-family: "Geist Mono", "DejaVu Sans Mono", monospace; font-size: 9pt; letter-spacing: 0.12em; text-transform: uppercase; color: #4a5568; }
.cover .one-line { font-size: 13pt; color: #2d3748; max-width: 140mm; }
.cover .foot { font-size: 9pt; color: #4a5568; border-top: 1px solid #c8d0dc; padding-top: 3mm; }
.front { break-before: page; }
.contents ol { list-style: none; padding: 0; margin: 0; font-size: 9.5pt; line-height: 1.35; } .contents li { margin: 0; } .contents .part-line { font-weight: 600; margin-top: 2.2mm; }
.contents a { color: inherit; text-decoration: none; }
.refs li { margin: 0 0 1.5mm; font-size: 8.5pt; }
.appendix { break-before: page; }
`;

export function documentHtml(doc: BlueprintDocument, svg: ReadonlyMap<string, DrawnSvg> = new Map()): string {
  const m = doc.meta;
  const blocks = (bs: Block[]) => bs.map((b) => blockHtml(b, svg)).join("\n");
  const control: [string, string][] = [
    ["Blueprint version", `${m.blueprintVersion} (model version ${m.modelVersion})`], ["Generated", m.date], ["Research current as of", m.researchAsOf ?? "—"],
    ["Variant", "Full blueprint"], ["Quality status", `${m.quality.passed} gates pass · ${m.quality.acknowledged} with findings to acknowledge · ${m.quality.failed} failing`],
    ["Template", doc.template],
  ];
  const contents = doc.parts.map((p) => `<li class="part-line">Part ${p.number} — ${esc(p.title)}</li>${p.sections.map((s) => `<li><a href="#s${s.number}">${s.number}. ${esc(s.title)}</a>${s.na !== null ? " (not applicable)" : ""}</li>`).join("")}`).join("")
    + `<li class="part-line"><a href="#references">References</a></li>${doc.appendices.map((a) => `<li><a href="#app-${a.letter}">Appendix ${a.letter}. ${esc(a.title)}</a></li>`).join("")}`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(m.title)} — engineering blueprint</title><style>${CSS}</style></head>
<body>
<section class="cover">
  <div><p class="eyebrow">Engineering blueprint</p><h1>${esc(m.title)}</h1>${m.oneLine ? `<p class="one-line">${esc(m.oneLine)}</p>` : ""}</div>
  <div class="foot">Prepared with PROJECT VISION · ${esc(m.author)} · ${esc(m.date)} · version ${esc(m.blueprintVersion)}</div>
</section>
<section class="front"><h2>Document control</h2><table><tbody>${control.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>
<h2>How to read this blueprint</h2>${blocks(doc.howToRead)}</section>
<nav class="front contents" aria-label="Contents"><h2>Contents</h2><ol>${contents}</ol></nav>
${doc.parts.map((p) => `<section class="part"><h2 class="part">Part ${p.number} — ${esc(p.title)}</h2>
${p.sections.map((s) => `<section id="s${s.number}"><h3 class="section"><span class="num">${s.number}</span> ${esc(s.title)}</h3>\n${blocks(s.blocks)}</section>`).join("\n")}</section>`).join("\n")}
<section class="appendix" id="references"><h2>References</h2>${doc.references.length ? `<ol class="refs">${doc.references.map((r) => `<li id="ref-${r.n}">[${r.n}] ${esc(r.text)}</li>`).join("")}</ol>` : "<p>No sources are cited.</p>"}</section>
${doc.appendices.map((a) => `<section class="appendix" id="app-${a.letter}"><h2>Appendix ${a.letter}. ${esc(a.title)}</h2>${blocks(a.blocks)}</section>`).join("\n")}
</body></html>`;
}
