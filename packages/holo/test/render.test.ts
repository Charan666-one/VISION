import { inflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drain, getWorkflow, type Db } from "@vision/core";
import { freshDb } from "../../core/test/helpers";
import { SECTION_TITLES, documentHtml, documentMarkdown, type BlueprintDocument, type Block } from "../src";
import { countsOf, drainExports, exportFile, holoHandlers, latestRender, listExports, makeExport, requestExport, zip } from "../src/server";
import { TODAY, projectAtRender } from "./flow";

let db: Db;
let close: () => Promise<void>;
let projectId: string;
let doc: BlueprintDocument;
beforeAll(async () => {
  ({ db, close } = await freshDb());
  const p = await projectAtRender(db);
  projectId = p.projectId;
  await drain(db, "w1", { ...p.handlers, ...holoHandlers({ now: () => TODAY }) });
}, 120_000);
afterAll(async () => close());

const blocks = (d: BlueprintDocument): Block[] => [...d.parts.flatMap((p) => p.sections.flatMap((s) => s.blocks)), ...d.appendices.flatMap((a) => a.blocks)];

/** Reads the entries of a ZIP (deflate or stored), for the Markdown export. */
function unzip(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const method = buf.readUInt16LE(i + 8);
    const size = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extra = buf.readUInt16LE(i + 28);
    const name = buf.subarray(i + 30, i + 30 + nameLen).toString("utf8");
    const data = buf.subarray(i + 30 + nameLen + extra, i + 30 + nameLen + extra + size);
    out.set(name, method === 8 ? inflateRawSync(data) : Buffer.from(data));
    i += 30 + nameLen + extra + size;
  }
  return out;
}

describe("Render", () => {
  it("assembles the blueprint, stores it by model version and reaches Ready", async () => {
    const w = (await getWorkflow(db, projectId))!;
    expect(w.state).toBe("Ready");
    const { rows: events } = await db.query(`SELECT type FROM workflow_events WHERE project_id = $1 AND type = 'blueprint_ready'`, [projectId]);
    expect(events).toHaveLength(1);
    const r = (await latestRender(db, projectId))!;
    expect(r.render_number).toBe(1);
    doc = r.document;
    const { rows: [v] } = await db.query(`SELECT current_version FROM projects WHERE id = $1`, [projectId]);
    // HOLO writes nothing to the Project Model: the render is of the version it read.
    expect(doc.meta.modelVersion).toBe(v.current_version);
  });

  it("has the five parts, all 28 sections in order, front matter, references and appendices A–E", () => {
    expect(doc.parts.map((p) => p.number)).toEqual(["I", "II", "III", "IV", "V"]);
    const secs = doc.parts.flatMap((p) => p.sections);
    expect(secs.map((s) => s.number)).toEqual(Array.from({ length: 28 }, (_, i) => i + 1));
    expect(secs.map((s) => s.title)).toEqual(Object.values(SECTION_TITLES));
    expect(doc.appendices.map((a) => a.letter)).toEqual(["A", "B", "C", "D", "E"]);
    expect(doc.meta.researchAsOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(doc.counts.requirements).toBeGreaterThan(0);
    expect(doc.counts.components).toBeGreaterThan(0);
  });

  it("numbers citations in order and lists every cited source once (C6)", () => {
    const cited = new Set(blocks(doc).flatMap((b) => (b.kind === "table" ? b.rows.flatMap((r) => r.cites) : b.kind === "entries" ? b.items.flatMap((i) => i.cites) : [])));
    expect(doc.references.map((r) => r.n)).toEqual(doc.references.map((_, i) => i + 1));
    expect([...cited].sort((a, b) => a - b)).toEqual(doc.references.map((r) => r.n));
    expect(doc.checks.find((c) => c.id === "C6")!.ok).toBe(true);
    for (const r of doc.references) expect(r.text).toMatch(/\(retrieved \d{4}-\d{2}-\d{2}\)\.$/);
  });

  it("puts a table after every diagram and a design-artefact label before code-shaped tables (C5, C7)", () => {
    const diagrams = blocks(doc).filter((b) => b.kind === "diagram");
    expect(diagrams.length).toBeGreaterThanOrEqual(4);
    for (const d of diagrams) if (d.kind === "diagram") expect(d.table.rows.length).toBeGreaterThan(0);
    expect(doc.checks.find((c) => c.id === "C5")!.ok).toBe(true);
    expect(doc.checks.find((c) => c.id === "C7")!.ok).toBe(true);
    const s20 = doc.parts[2]!.sections.find((s) => s.number === 20)!;
    expect(s20.blocks.find((b) => b.kind === "callout")).toMatchObject({ type: "artefact", text: "Design artefact — not for direct execution" });
  });

  it("marks every row with its provenance and keeps the AI-use statement (D3, D23)", () => {
    const rows = blocks(doc).flatMap((b) => (b.kind === "table" ? b.rows : []));
    expect(rows.filter((r) => r.key).every((r) => r.mark !== null)).toBe(true);
    const e = doc.appendices.find((a) => a.letter === "E")!;
    expect(JSON.stringify(e.blocks)).toContain("cannot be removed (D23)");
    const models = e.blocks.find((b) => b.kind === "table")!;
    expect(models.kind === "table" && models.rows.length).toBeGreaterThan(0);
    // Confirmed items exist: the user confirmed the reconstruction at Checkpoint 1.
    const fig = e.blocks.find((b) => b.kind === "figures")!;
    expect(fig.kind === "figures" && Number(fig.items.find((i) => i.label === "User-confirmed")!.value)).toBeGreaterThan(0);
  });

  it("runs the template checks and lists them in §28, never blocking", () => {
    expect(doc.checks.map((c) => c.id)).toEqual(["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8", "C9"]);
    const s28 = doc.parts[4]!.sections.find((s) => s.number === 28)!;
    const list = s28.blocks.find((b) => b.kind === "bullets")!;
    expect(list.kind === "bullets" && list.items).toHaveLength(9);
    for (const c of doc.checks.filter((c) => !c.ok && c.section)) {
      const s = doc.parts.flatMap((p) => p.sections).find((x) => x.number === c.section)!;
      expect(JSON.stringify(s.blocks)).toContain(`Template check ${c.id} failed`);
    }
  });

  it("is deterministic: the same model version gives the same document", async () => {
    const { assemble } = await import("../src");
    const { loadBlueprintInput } = await import("../src/server");
    const input = await loadBlueprintInput(db, projectId, { now: TODAY, renderNumber: 1 });
    expect(JSON.parse(JSON.stringify(assemble(input)))).toEqual(JSON.parse(JSON.stringify(doc)));
  });
});

describe("Exports", () => {
  it("writes HTML and Markdown with the same 28 headings and counts (cross-format check)", () => {
    const html = documentHtml(doc);
    const md = documentMarkdown(doc);
    const htmlHeads = [...html.matchAll(/<h3 class="section"><span class="num">(\d+)<\/span> ([^<]+)<\/h3>/g)].map((m) => `${m[1]}. ${m[2]!.replace(/&amp;/g, "&")}`);
    const mdHeads = [...md.matchAll(/^### (\d+)\. (.+)$/gm)].map((m) => `${m[1]}. ${m[2]}`);
    expect(htmlHeads).toHaveLength(28);
    expect(mdHeads).toEqual(htmlHeads);
    expect(md).toContain("```mermaid");
    expect(md).toMatch(/\((user|inferred|confirmed|uncertain)\) /);
    expect(html).not.toMatch(/<script/i);
    // Every reference appears in both.
    for (const r of doc.references) {
      expect(md).toContain(`[${r.n}] `);
      expect(html).toContain(`id="ref-${r.n}"`);
    }
  });

  it("writes a ZIP that unpacks to the same files", () => {
    const files = unzip(zip([{ path: "a/b.md", data: Buffer.from("# hello\n") }, { path: "a/images/x.png", data: Buffer.from([1, 2, 3]) }]));
    expect(files.get("a/b.md")!.toString()).toBe("# hello\n");
    expect([...files.get("a/images/x.png")!]).toEqual([1, 2, 3]);
  });

  it("makes PDF, DOCX and Markdown files on request, once per render and format", async () => {
    const pdf = await requestExport(db, projectId, "pdf");
    const again = await requestExport(db, projectId, "pdf");
    expect(again.id).toBe(pdf.id);
    await requestExport(db, projectId, "docx");
    await requestExport(db, projectId, "markdown");
    expect(await drainExports(db, makeExport)).toBe(3);
    const rows = await listExports(db, projectId);
    expect(rows.map((r) => [r.format, r.status, r.error])).toEqual(expect.arrayContaining([["pdf", "succeeded", null], ["docx", "succeeded", null], ["markdown", "succeeded", null]]));
    for (const r of rows) expect(r.counts).toEqual(countsOf(doc));

    const get = async (f: string) => (await exportFile(db, projectId, rows.find((r) => r.format === f)!.id))!;
    const p = await get("pdf");
    expect(p.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(p.bytes.length).toBeGreaterThan(50_000);
    const d = await get("docx");
    expect(d.bytes.subarray(0, 2).toString()).toBe("PK");
    const docxFiles = unzip(d.bytes);
    const xml = docxFiles.get("word/document.xml")!.toString();
    // Heading 2 for each section; images with alt text for the diagrams.
    expect((xml.match(/<w:pStyle w:val="Heading2"\/>/g) ?? []).length).toBe(28);
    expect([...docxFiles.keys()].filter((k) => k.startsWith("word/media/")).length).toBeGreaterThanOrEqual(4);
    expect(xml).toContain("The same content follows as a table.");
    const m = await get("markdown");
    const mdFiles = unzip(m.bytes);
    const md = [...mdFiles].find(([k]) => k.endsWith(".md"))![1].toString();
    const images = [...md.matchAll(/\]\((images\/[^)]+\.png)\)/g)].map((x) => x[1]!);
    expect(images.length).toBeGreaterThanOrEqual(4);
    for (const img of images) expect([...mdFiles.keys()].some((k) => k.endsWith(img))).toBe(true);
  }, 120_000);

  it("records a failed export with its error and lets it be asked for again", async () => {
    await db.query(`DELETE FROM exports WHERE project_id = $1`, [projectId]);
    await requestExport(db, projectId, "pdf");
    await drainExports(db, async () => { throw new Error("no browser"); });
    const [failed] = await listExports(db, projectId);
    expect([failed!.status, failed!.error]).toEqual(["failed", "no browser"]);
    const retry = await requestExport(db, projectId, "pdf");
    expect(retry.id).not.toBe(failed!.id);
    expect(retry.status).toBe("queued");
  });
});
