import type { BlueprintDocument } from "../document";
import { documentHtml } from "../html";
import { documentMarkdown, imagePath } from "../markdown";
import { drawDiagrams, launch, printPdf } from "./browser";
import { documentDocx } from "./docx";
import type { ExportFile, ExportFormat, Exporter } from "./render";
import { zip } from "./zip";

/** The file name of an export: "study-scheduler-blueprint-v1.pdf". */
export function fileName(doc: BlueprintDocument, ext: string): string {
  const slug = doc.meta.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "project";
  return `${slug}-blueprint-v${doc.meta.blueprintVersion}.${ext}`;
}

/** The counts every format is checked against (Blueprint Template 7). */
export const countsOf = (doc: BlueprintDocument): Record<string, number> => ({ ...doc.counts, na: doc.parts.flatMap((p) => p.sections).filter((s) => s.na !== null).length });

/** Makes a file of a render. One Chromium per file keeps the worker simple; a file takes seconds. */
export const makeExport: Exporter = async (doc: BlueprintDocument, format: ExportFormat): Promise<ExportFile> => {
  const browser = await launch();
  try {
    if (format === "pdf") {
      const drawn = await drawDiagrams(browser, doc, { png: false });
      const html = documentHtml(doc, new Map([...drawn].map(([k, v]) => [k, { svg: v.svg, landscape: v.landscape }])));
      return { filename: fileName(doc, "pdf"), mime: "application/pdf", bytes: await printPdf(browser, html, doc), counts: countsOf(doc) };
    }
    const drawn = await drawDiagrams(browser, doc);
    if (format === "docx") {
      return { filename: fileName(doc, "docx"), mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", bytes: await documentDocx(doc, drawn), counts: countsOf(doc) };
    }
    const base = fileName(doc, "md").replace(/\.md$/, "");
    const files = [{ path: `${base}/${base}.md`, data: Buffer.from(documentMarkdown(doc), "utf8") },
      ...[...drawn].filter(([, d]) => d.png.length).map(([id, d]) => ({ path: `${base}/${imagePath(id)}`, data: d.png }))];
    return { filename: `${base}-markdown.zip`, mime: "application/zip", bytes: zip(files, new Date(doc.meta.generatedAt)), counts: countsOf(doc) };
  } finally {
    await browser.close();
  }
};
