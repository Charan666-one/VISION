"use client";

import { useState, useTransition } from "react";
import { requestExportAction } from "@/app/actions";
import type { BlueprintStatus, ExportItem } from "@/lib/view";
import { EngineTag, FormError, StatusLabel, btnPrimary, btnSecondary } from "../primitives";

/**
 * Exports & sharing (Blueprint Template 7; Workflow Spec 3, Render): PDF, DOCX and Markdown are
 * made from the latest render when you ask, by the worker, and kept until the next render. Each
 * file carries the AI-use statement and the provenance marks; neither can be turned off (D23).
 */

const FORMATS: { format: ExportItem["format"]; name: string; what: string }[] = [
  { format: "pdf", name: "PDF", what: "A4, with a running header and page numbers; diagrams as vector graphics, each followed by its table." },
  { format: "docx", name: "Word (DOCX)", what: "Word heading styles, so the contents table updates in Word; numbered captions; diagrams as images with alt text." },
  { format: "markdown", name: "Markdown", what: "One GitHub-flavoured Markdown file plus an images folder, in a ZIP; diagrams as Mermaid blocks with an image fallback." },
];

const size = (n: number | null) => (n === null ? "" : n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

export function Exports({ projectId, status }: { projectId: string; status: BlueprintStatus }) {
  const r = status.render!;
  return (
    <div className="mx-auto w-full max-w-[880px] px-6 pb-24 pt-8">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <EngineTag code="HL" />
        <span className="font-mono text-[12px] text-ink-3">
          blueprint version {r.number} · model version {r.modelVersion} · rendered {r.createdAt.slice(0, 10)}
        </span>
      </div>
      <h1 className="mt-4 font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em]">Exports &amp; sharing</h1>
      <p className="mt-3 max-w-[680px] text-[15px] leading-6 text-ink-2">
        Download the blueprint as a file. Every file is made from the same render as the Blueprint view, with the same 28 sections and counts, and includes the provenance marks and the method and
        provenance statement (Appendix E), which cannot be removed.
      </p>

      <ul className="mt-8 divide-y divide-line border-y border-line">
        {FORMATS.map((f) => (
          <FormatRow key={f.format} projectId={projectId} name={f.name} what={f.what} format={f.format} renderNumber={r.number} items={status.exports.filter((e) => e.format === f.format)} />
        ))}
      </ul>

      <section aria-labelledby="share-h" className="mt-10">
        <h2 id="share-h" className="text-[16px] font-semibold">
          Sharing
        </h2>
        <p className="mt-2 max-w-[680px] text-[14px] leading-[22px] text-ink-3">
          A read-only link to the web view needs VISION to be hosted with accounts; this version runs locally for one user (D20), so there is no link to share yet. Send a downloaded file instead.
        </p>
        <button type="button" disabled className={`${btnSecondary} mt-3`} title="Needs hosting and accounts (D20)">
          Create read-only link
        </button>
      </section>
    </div>
  );
}

function FormatRow({ projectId, name, what, format, renderNumber, items }: { projectId: string; name: string; what: string; format: ExportItem["format"]; renderNumber: number; items: ExportItem[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const current = items.find((e) => e.renderNumber === renderNumber && e.status !== "failed") ?? null;
  const lastFailed = items.find((e) => e.renderNumber === renderNumber && e.status === "failed");
  const older = items.find((e) => e.renderNumber < renderNumber && e.status === "succeeded");
  const ask = () =>
    start(async () => {
      const res = await requestExportAction(projectId, format);
      setError(res.ok ? null : res.error);
    });
  return (
    <li className="grid gap-4 py-5 sm:grid-cols-[1fr_auto] sm:items-center">
      <div>
        <p className="text-[15px] font-medium text-ink">{name}</p>
        <p className="mt-1 max-w-[560px] text-[13px] leading-5 text-ink-3">{what}</p>
        {current?.status === "succeeded" && (
          <p className="mt-2 font-mono text-[12px] text-ink-2">
            {current.filename} · {size(current.size)}
          </p>
        )}
        {!current && lastFailed && <p className="mt-2 text-[13px] text-error">The last attempt failed: {lastFailed.error}</p>}
        {!current && older && <p className="mt-2 text-[12px] text-ink-3">A file of blueprint version {older.renderNumber} exists; this version has not been exported yet.</p>}
        <FormError message={error} />
      </div>
      <div className="flex items-center gap-3">
        {current?.status === "succeeded" ? (
          <a href={`/api/projects/${projectId}/exports/${current.id}`} className={btnPrimary} download>
            Download {format === "markdown" ? "ZIP" : format.toUpperCase()}
          </a>
        ) : current ? (
          <StatusLabel tone="cyan">{current.status === "queued" ? "Queued" : "Making the file…"}</StatusLabel>
        ) : (
          <button type="button" disabled={pending} onClick={ask} className={btnSecondary}>
            {pending ? "Asking…" : lastFailed ? "Try again" : `Make ${format === "markdown" ? "Markdown" : format.toUpperCase()}`}
          </button>
        )}
      </div>
    </li>
  );
}
