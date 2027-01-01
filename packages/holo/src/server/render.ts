import { randomUUID } from "node:crypto";
import type { Db, HandlerRegistry, TaskContext, TaskOutcome } from "@vision/core";
import { assemble } from "../assemble";
import type { BlueprintDocument } from "../document";
import { loadBlueprintInput } from "./load";

/**
 * HOLO.render, the Render stage (Workflow Spec 3; Engine Contracts 11): builds the document model
 * of the current model version and stores it as a render artefact. Deterministic, no model call,
 * and it writes nothing to the Project Model. The web reader reads the latest render; PDF, DOCX
 * and Markdown are made from a render only when the user asks (exports, below).
 */

export const RENDER_VERSION = "holo.render@1";

export interface RenderRow {
  id: string;
  project_id: string;
  render_number: number;
  model_version: number;
  template: string;
  document: BlueprintDocument;
  created_at: Date;
}

export async function renderBlueprint(db: Db, projectId: string, now: Date): Promise<RenderRow> {
  const { rows: [n] } = await db.query<{ n: number }>(`SELECT coalesce(max(render_number), 0)::int + 1 AS n FROM renders WHERE project_id = $1`, [projectId]);
  const doc = assemble(await loadBlueprintInput(db, projectId, { now, renderNumber: n!.n }));
  const { rows: [row] } = await db.query<RenderRow>(
    `INSERT INTO renders(project_id, render_number, model_version, template, document, checks) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [projectId, n!.n, doc.meta.modelVersion, doc.template, doc, JSON.stringify(doc.checks)],
  );
  return row!;
}

export function holoHandlers(opts: { now?: () => Date } = {}): HandlerRegistry {
  const now = opts.now ?? (() => new Date());
  const run = async (ctx: TaskContext): Promise<TaskOutcome> => {
    const r = await renderBlueprint(ctx.db, ctx.job.project_id, now());
    const failed = r.document.checks.filter((c) => !c.ok);
    await ctx.progress(1, 1, `blueprint ${r.render_number} assembled · ${r.document.counts.sections} sections · template checks: ${failed.length ? `${failed.map((c) => c.id).join(", ")} flagged` : "all pass"}`);
    return { status: "succeeded", summary: { render: r.render_number, checks_failed: failed.map((c) => c.id) } };
  };
  return { "HOLO.render": { version: "1.0", run } };
}

export async function latestRender(db: Db, projectId: string): Promise<RenderRow | null> {
  const { rows } = await db.query<RenderRow>(`SELECT * FROM renders WHERE project_id = $1 ORDER BY render_number DESC LIMIT 1`, [projectId]);
  return rows[0] ?? null;
}

// ---------------------------------------------------------------- exports

export const EXPORT_FORMATS = ["pdf", "docx", "markdown"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface ExportRow {
  id: string;
  project_id: string;
  render_id: string;
  format: ExportFormat;
  status: "queued" | "running" | "succeeded" | "failed";
  attempts: number;
  filename: string | null;
  mime: string | null;
  size: number | null;
  counts: Record<string, number> | null;
  error: string | null;
  requested_at: Date;
  finished_at: Date | null;
}
const COLS = "id, project_id, render_id, format, status, attempts, filename, mime, size, counts, error, requested_at, finished_at";

/** Asks for a file of the latest render. Asking again for one already queued or made returns it. */
export async function requestExport(db: Db, projectId: string, format: ExportFormat): Promise<ExportRow> {
  const r = await latestRender(db, projectId);
  if (!r) throw new Error("the blueprint has not been rendered yet");
  const { rows } = await db.query<ExportRow>(
    `INSERT INTO exports(project_id, render_id, format, status) VALUES ($1, $2, $3, 'queued')
     ON CONFLICT (render_id, format) WHERE status <> 'failed' DO UPDATE SET format = excluded.format RETURNING ${COLS}`,
    [projectId, r.id, format],
  );
  return rows[0]!;
}

export async function listExports(db: Db, projectId: string): Promise<ExportRow[]> {
  const { rows } = await db.query<ExportRow>(`SELECT ${COLS} FROM exports WHERE project_id = $1 ORDER BY requested_at DESC, id`, [projectId]);
  return rows;
}

export async function exportFile(db: Db, projectId: string, exportId: string): Promise<{ filename: string; mime: string; bytes: Buffer } | null> {
  const { rows } = await db.query<{ filename: string; mime: string; bytes: Buffer }>(
    `SELECT filename, mime, bytes FROM exports WHERE id = $1 AND project_id = $2 AND status = 'succeeded'`, [exportId, projectId]);
  return rows[0] ?? null;
}

export interface ExportFile {
  filename: string;
  mime: string;
  bytes: Buffer;
  /** What the file was made with, for the cross-format check (template 7). */
  counts: Record<string, number>;
}
export type Exporter = (doc: BlueprintDocument, format: ExportFormat) => Promise<ExportFile>;

const LEASE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 2;

/** Makes the next requested file, if any. Returns false when there was nothing to do. */
export async function runExportOnce(db: Db, exporter: Exporter, workerId = `exports-${randomUUID().slice(0, 8)}`): Promise<boolean> {
  // A worker that died mid-export gives its claim back once the lease ends.
  await db.query(`UPDATE exports SET status = CASE WHEN attempts >= $1 THEN 'failed' ELSE 'queued' END,
      error = CASE WHEN attempts >= $1 THEN 'the worker stopped responding' ELSE error END, worker_id = NULL
    WHERE status = 'running' AND lease_until < now()`, [MAX_ATTEMPTS]);
  const { rows: [job] } = await db.query<{ id: string; render_id: string; format: ExportFormat }>(
    `UPDATE exports SET status = 'running', attempts = attempts + 1, worker_id = $1, lease_until = now() + ($2 || ' milliseconds')::interval
      WHERE id = (SELECT id FROM exports WHERE status = 'queued' ORDER BY requested_at, id LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING id, render_id, format`,
    [workerId, String(LEASE_MS)],
  );
  if (!job) return false;
  const { rows: [r] } = await db.query<{ document: BlueprintDocument; project_id: string }>(`SELECT document, project_id FROM renders WHERE id = $1`, [job.render_id]);
  try {
    const f = await exporter(r!.document, job.format);
    await db.query(
      `UPDATE exports SET status = 'succeeded', filename = $3, mime = $4, bytes = $5, size = $6, counts = $7, error = NULL, finished_at = now(), lease_until = NULL
        WHERE id = $1 AND worker_id = $2`,
      [job.id, workerId, f.filename, f.mime, f.bytes, f.bytes.length, f.counts],
    );
    await db.query(`INSERT INTO workflow_events(project_id, type, data) VALUES ($1, 'export_ready', $2)`, [r!.project_id, { format: job.format, export: job.id }]);
  } catch (err) {
    // The web view keeps the last good render; the export shows the error (Workflow Spec 3).
    await db.query(`UPDATE exports SET status = 'failed', error = $3, finished_at = now(), lease_until = NULL WHERE id = $1 AND worker_id = $2`,
      [job.id, workerId, (err as Error).message.slice(0, 500)]);
    await db.query(`INSERT INTO workflow_events(project_id, type, data) VALUES ($1, 'export_failed', $2)`, [r!.project_id, { format: job.format, export: job.id }]);
  }
  return true;
}

export async function drainExports(db: Db, exporter: Exporter, max = 20): Promise<number> {
  let n = 0;
  while (n < max && (await runExportOnce(db, exporter))) n++;
  return n;
}
