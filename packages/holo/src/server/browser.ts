import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { BlueprintDocument } from "../document";

/**
 * The headless browser HOLO draws with (D38): Mermaid runs in Chromium to turn each diagram into
 * SVG (for the PDF) and PNG (for DOCX and Markdown), and Chromium prints the HTML to PDF. The
 * worker needs Chromium installed; Playwright is used to drive it.
 */

/** The small part of Playwright HOLO uses (Playwright is provided by the machine, not installed by VISION). */
interface Page {
  setContent(html: string, o?: { waitUntil?: "load" }): Promise<void>;
  addScriptTag(o: { path: string }): Promise<unknown>;
  evaluate<R, A>(fn: (a: A) => R | Promise<R>, arg: A): Promise<R>;
  locator(sel: string): { boundingBox(): Promise<{ width: number; height: number } | null>; screenshot(o: { type: "png" }): Promise<Buffer> };
  pdf(o: Record<string, unknown>): Promise<Buffer>;
  close(): Promise<void>;
}
export interface Browser {
  newPage(o?: { deviceScaleFactor?: number; viewport?: { width: number; height: number } }): Promise<Page>;
  close(): Promise<void>;
}
// In the page: Mermaid is a global once its script is added.
type Mermaid = { initialize: (c: unknown) => void; render: (id: string, t: string) => Promise<{ svg: string }> };
const require = createRequire(import.meta.url);

export async function launch(): Promise<Browser> {
  let pw: { chromium: { launch(): Promise<Browser> } };
  try {
    pw = require("playwright") as typeof pw;
  } catch {
    throw new Error("exports need Chromium, driven by Playwright, on the worker; Playwright is not installed here");
  }
  return pw.chromium.launch();
}

export interface DrawnDiagram {
  svg: string;
  /** Printed on its own landscape page: too wide to read on a portrait one. */
  landscape: boolean;
  png: Buffer;
  /** CSS pixels of the PNG at scale 1. */
  width: number;
  height: number;
}

/** Resolved when drawing, not on import: the web app bundles this module without drawing anything. */
const mermaidBundle = () => join(dirname(require.resolve("mermaid/package.json")), "dist/mermaid.min.js");

export function diagramsOf(doc: BlueprintDocument): { id: string; mermaid: string; label: string }[] {
  return [...doc.parts.flatMap((p) => p.sections.flatMap((s) => s.blocks)), ...doc.appendices.flatMap((a) => a.blocks)]
    .flatMap((b) => (b.kind === "diagram" ? [{ id: b.id, mermaid: b.mermaid, label: `${b.caption}. ${b.description}` }] : []));
}

/** The box a diagram prints in, in CSS pixels: A4 portrait or landscape, less margins, caption and header. */
const PORTRAIT = { w: 680, h: 860 };
const LANDSCAPE = { w: 985, h: 560 };
/** How large a diagram prints in a box (1 = natural size), from its SVG viewBox. */
export function printScale(svg: string, box = PORTRAIT): number {
  const m = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!m) return 1;
  return Math.min(1, box.w / Number(m[1]), box.h / Number(m[2]));
}
/** Below this scale the labels are too small to read on a portrait page. */
const READABLE = 0.6;

/** Draws every diagram of a document; a diagram Mermaid cannot draw is left out (its table still prints). */
export async function drawDiagrams(browser: Browser, doc: BlueprintDocument, opts: { png?: boolean } = {}): Promise<Map<string, DrawnDiagram>> {
  const list = diagramsOf(doc);
  const out = new Map<string, DrawnDiagram>();
  if (!list.length) return out;
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1400, height: 900 } });
  try {
    await page.setContent(`<!DOCTYPE html><html><body style="margin:0;background:#fff"><div id="stage" style="display:inline-block;padding:8px;background:#fff"></div></body></html>`);
    await page.addScriptTag({ path: mermaidBundle() });
    await page.evaluate(() => {
      (globalThis as unknown as { mermaid: Mermaid }).mermaid.initialize({
        startOnLoad: false, theme: "neutral", securityLevel: "strict", fontFamily: "Inter, 'DejaVu Sans', Arial, sans-serif",
        flowchart: { htmlLabels: false, useMaxWidth: false }, er: { useMaxWidth: false },
      });
    }, null);
    let i = 0;
    for (const d of list) {
      const draw = (text: string) => page.evaluate(async ([t, id]: readonly [string, string]) => {
        try {
          const r = await (globalThis as unknown as { mermaid: Mermaid }).mermaid.render(id, t);
          return r.svg;
        } catch {
          return null;
        }
      }, [text, `holo-d${i++}`] as const);
      let svg = await draw(d.mermaid);
      if (!svg) continue;
      // A left-to-right flowchart too wide for the page is drawn top to bottom when that is larger in print.
      let landscape = false;
      if (d.mermaid.startsWith("flowchart LR")) {
        const tall = await draw(d.mermaid.replace(/^flowchart LR/, "flowchart TB"));
        // The largest print of the two directions on a portrait page, or of either on a landscape page.
        const options = [{ svg, landscape: false }, ...(tall ? [{ svg: tall, landscape: false }] : [])];
        for (const o of [...options]) options.push({ svg: o.svg, landscape: true });
        const scale = (o: { svg: string; landscape: boolean }) => printScale(o.svg, o.landscape ? LANDSCAPE : PORTRAIT);
        const portrait = options.filter((o) => !o.landscape).sort((a, b) => scale(b) - scale(a))[0]!;
        const wide = options.filter((o) => o.landscape).sort((a, b) => scale(b) - scale(a))[0]!;
        ({ svg, landscape } = scale(portrait) >= READABLE || scale(wide) < scale(portrait) * 1.2 ? portrait : wide);
      } else landscape = printScale(svg) < READABLE && printScale(svg, LANDSCAPE) >= printScale(svg) * 1.2;
      let png: Buffer = Buffer.alloc(0);
      let width = 0;
      let height = 0;
      if (opts.png !== false) {
        await page.evaluate((s: string) => { (globalThis as unknown as { document: { getElementById(id: string): { innerHTML: string } } }).document.getElementById("stage").innerHTML = s; }, svg);
        const el = page.locator("#stage");
        const box = (await el.boundingBox())!;
        width = Math.ceil(box.width);
        height = Math.ceil(box.height);
        png = await el.screenshot({ type: "png" });
      }
      out.set(d.id, { svg, landscape, png, width, height });
    }
  } finally {
    await page.close();
  }
  return out;
}

/** Prints the HTML to an A4 PDF with a running header (project, version) and page numbers. */
export async function printPdf(browser: Browser, html: string, doc: BlueprintDocument): Promise<Buffer> {
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: "load" });
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const style = "font-family: 'DejaVu Sans', Arial, sans-serif; font-size: 7.5pt; color: #4a5568; width: 100%; padding: 0 18mm;";
    return await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: `<div style="${style} display:flex; justify-content:space-between;"><span>${esc(doc.meta.title)} · engineering blueprint</span><span>Version ${esc(doc.meta.blueprintVersion)} · ${esc(doc.meta.date)}</span></div>`,
      footerTemplate: `<div style="${style} text-align:right;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>`,
      tagged: true,
      outline: true,
    });
  } finally {
    await page.close();
  }
}
