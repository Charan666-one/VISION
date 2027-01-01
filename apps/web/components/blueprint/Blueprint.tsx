import type { Block, BlueprintDocument, Row, Table } from "@vision/holo";
import type { DiagramView } from "@/lib/view";
import { Diagram } from "../Diagram";
import { EngineTag, ProvenanceMark, StatusLabel } from "../primitives";

/**
 * The Blueprint reader (Blueprint Template 7, web): the latest render of the document model,
 * section by section, exactly as the PDF, DOCX and Markdown files are made from it. Read-only:
 * changes are made in the areas where each part was decided, then the blueprint is rendered again.
 */

export function blueprintIndex(doc: BlueprintDocument) {
  return doc.parts.map((p) => ({ part: `Part ${p.number} — ${p.title}`, sections: p.sections.map((s) => ({ anchor: `s${s.number}`, label: `${s.number}. ${s.title}`, na: s.na !== null })) }));
}

export function BlueprintIndex({ doc }: { doc: BlueprintDocument }) {
  return (
    <ol className="flex flex-col gap-2">
      {blueprintIndex(doc).map((p) => (
        <li key={p.part}>
          <span className="label block px-2 pb-1 text-[10.5px] text-ink-3">{p.part}</span>
          <ol>
            {p.sections.map((s) => (
              <li key={s.anchor}>
                <a href={`#${s.anchor}`} className={`block truncate rounded-[6px] px-2 py-0.5 text-[12.5px] leading-5 hover:bg-elevated/60 hover:text-ink ${s.na ? "text-ink-3" : "text-ink-2"}`}>
                  {s.label}
                </a>
              </li>
            ))}
          </ol>
        </li>
      ))}
      <li>
        <a href="#references" className="block rounded-[6px] px-2 py-0.5 text-[12.5px] text-ink-2 hover:bg-elevated/60 hover:text-ink">References and appendices</a>
      </li>
    </ol>
  );
}

const KEY = /^[A-Z]{2,4}-\d{3}$/;

function Cites({ ns }: { ns: number[] }) {
  if (!ns.length) return null;
  return (
    <span className="ml-1 font-mono text-[11px] text-cyan">
      {ns.map((n) => (
        <a key={n} href={`#ref-${n}`} className="hover:underline">
          [{n}]
        </a>
      ))}
    </span>
  );
}

function TableBlock({ t }: { t: Table }) {
  return (
    <figure className="mt-5">
      <figcaption className="mb-2 text-[12px] text-ink-3">
        <span className="mr-2 font-mono">{t.id}</span>
        {t.caption}
      </figcaption>
      <div className="overflow-x-auto">
        <table className={`w-full text-left text-[13px] ${t.artefact ? "font-mono text-[12px]" : ""}`}>
          <thead>
            <tr className="label text-ink-3">
              {t.columns.map((c, i) => (
                <th key={i} scope="col" className="py-1.5 pr-4 font-normal">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r: Row, i) => (
              <tr key={i} className={`border-t border-line align-top ${r.highlight ? "bg-warning/5" : ""}`}>
                {r.cells.map((c, j) => (
                  <td key={j} className={`py-2 pr-4 leading-5 ${j === 0 ? "text-ink" : "text-ink-2"} ${KEY.test(c.trim()) ? "whitespace-nowrap font-mono text-[12px]" : ""}`}>
                    {j === 0 && r.mark && (
                      <span className="mr-1.5">
                        <ProvenanceMark kind={r.mark} />
                      </span>
                    )}
                    {c}
                    {j === r.cells.length - 1 && <Cites ns={r.cites} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

const CALLOUT: Record<string, { title: string; cls: string }> = {
  verdict: { title: "Verdict", cls: "border-success" },
  artefact: { title: "Design artefact", cls: "border-violet" },
  gap: { title: "Gap", cls: "border-warning" },
  na: { title: "Not applicable", cls: "border-line-strong" },
  assumption: { title: "Relies on an assumption", cls: "border-warning" },
  override: { title: "Your choice differs from VISION's recommendation", cls: "border-warning" },
};

function diagramView(b: Extract<Block, { kind: "diagram" }>): DiagramView {
  const rows = b.table.rows.map((r) => r.cells);
  const linked = rows.filter((r) => r[1] !== "—");
  return {
    id: b.id, title: `${b.id} · ${b.caption}`, description: b.description, mermaid: b.mermaid, er: b.mermaid.startsWith("erDiagram"),
    nodes: new Set(rows.flatMap((r) => (r[1] === "—" ? [r[0]] : [r[0], r[2]]))).size, edges: linked.length, table: { columns: b.table.columns, rows },
  };
}

export function BlockView({ b }: { b: Block }) {
  switch (b.kind) {
    case "narrative":
      return (
        <div className="mt-4 flex max-w-[760px] gap-3">
          <span className="mt-1.5">
            <ProvenanceMark kind={b.mark} />
          </span>
          <div className="whitespace-pre-line text-[15px] leading-[25px] text-ink-2">{b.text}</div>
        </div>
      );
    case "paragraph":
      return <p className="mt-3 max-w-[760px] text-[14px] leading-[22px] text-ink-2">{b.text}</p>;
    case "subheading":
      return (
        <h4 className="mt-7 text-[14px] font-semibold">
          <span className="mr-2 font-mono text-[11px] font-normal text-ink-3">{b.number}</span>
          {b.title}
        </h4>
      );
    case "bullets":
      return (
        <ul className="mt-3 max-w-[760px] list-disc space-y-1 pl-5 text-[14px] leading-[22px] text-ink-2">
          {b.items.map((i, k) => (
            <li key={k}>{i}</li>
          ))}
        </ul>
      );
    case "table":
      return <TableBlock t={b} />;
    case "figures":
      return (
        <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
          {b.items.map((f) => (
            <div key={f.label}>
              <dt className="label text-ink-3">{f.label}</dt>
              <dd className="mt-1 font-mono text-[17px] text-ink tabular">{f.value}</dd>
            </div>
          ))}
        </dl>
      );
    case "callout":
      return (
        <aside role="note" className={`mt-5 max-w-[760px] border-l-2 bg-surface/60 py-2 pl-4 pr-3 text-[13.5px] leading-[21px] text-ink-2 ${CALLOUT[b.type]!.cls}`}>
          <strong className="mr-1 font-semibold text-ink">{CALLOUT[b.type]!.title}.</strong>
          {b.text}
        </aside>
      );
    case "entries":
      return (
        <div className="mt-4 divide-y divide-line border-y border-line">
          {b.items.map((e) => (
            <div key={e.key} className="py-3">
              <p className="flex items-center gap-2 text-[14px] font-medium text-ink">
                <ProvenanceMark kind={e.mark} />
                {e.title}
                <span className="font-mono text-[11px] font-normal text-ink-3">{e.key}</span>
                <Cites ns={e.cites} />
              </p>
              <dl className="mt-2 grid grid-cols-[150px_1fr] gap-x-4 gap-y-1 text-[13px] leading-5">
                {e.fields.map((f) => (
                  <div key={f.label} className="contents">
                    <dt className="text-ink-3">{f.label}</dt>
                    <dd className="text-ink-2">{f.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      );
    case "diagram":
      return (
        <div className="mt-5">
          <Diagram d={diagramView(b)} />
        </div>
      );
  }
}

export function Blueprint({ doc, exportsHref }: { doc: BlueprintDocument; exportsHref: string }) {
  const m = doc.meta;
  const failed = doc.checks.filter((c) => !c.ok);
  return (
    <div className="mx-auto w-full max-w-[960px] px-6 pb-24 pt-8">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <EngineTag code="HL" />
        <StatusLabel tone="success">Rendered · version {m.blueprintVersion}</StatusLabel>
        <span className="font-mono text-[12px] text-ink-3">
          model version {m.modelVersion} · {m.date} · research as of {m.researchAsOf ?? "—"}
        </span>
      </div>
      <h1 className="mt-4 font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em]">{m.title}</h1>
      {m.oneLine && <p className="mt-2 max-w-[680px] text-[16px] leading-6 text-ink-2">{m.oneLine}</p>}
      <p className="mt-4 max-w-[720px] text-[14px] leading-[22px] text-ink-3">
        The engineering blueprint, as HOLO assembled it from the Project Model. The PDF, DOCX and Markdown files on{" "}
        <a href={exportsHref} className="text-cyan underline-offset-4 hover:underline">
          Exports
        </a>{" "}
        are made from this same render. It is a plan, not an implementation (D6).
      </p>
      <dl className="mt-6 grid max-w-[720px] grid-cols-2 gap-x-8 gap-y-3 border-y border-line py-4 sm:grid-cols-4">
        {[
          ["Requirements", doc.counts.requirements],
          ["Components", doc.counts.components],
          ["Risks", doc.counts.risks],
          ["References", doc.counts.references],
        ].map(([k, v]) => (
          <div key={k as string}>
            <dt className="label text-ink-3">{k}</dt>
            <dd className="mt-1 font-mono text-[18px] text-ink tabular">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-[13px] text-ink-3">
        Template checks: {failed.length ? `${failed.map((c) => c.id).join(", ")} flagged, shown as gaps in their sections and listed in §28` : "all nine pass"} · Quality gates: {m.quality.passed} pass
        {m.quality.acknowledged ? `, ${m.quality.acknowledged} with findings to acknowledge` : ""}
        {m.quality.failed ? `, ${m.quality.failed} failing` : ""}.
      </p>

      <section aria-label="How to read this blueprint" className="mt-10">
        <h2 className="text-[16px] font-semibold">How to read this blueprint</h2>
        {doc.howToRead.map((b, i) => (
          <BlockView key={i} b={b} />
        ))}
      </section>

      {doc.parts.map((p) => (
        <section key={p.number} aria-label={`Part ${p.number}`} className="mt-16">
          <p className="label border-t border-line-strong pt-4 text-ink-3">
            Part {p.number} — {p.title}
          </p>
          {p.sections.map((s) => (
            <section key={s.number} id={`s${s.number}`} aria-labelledby={`s${s.number}-h`} className="mt-10 scroll-mt-6">
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-[11px] text-ink-3">{String(s.number).padStart(2, "0")}</span>
                <h2 id={`s${s.number}-h`} className="text-[18px] font-semibold leading-7">
                  {s.title}
                </h2>
              </div>
              {s.blocks.map((b, i) => (
                <BlockView key={i} b={b} />
              ))}
            </section>
          ))}
        </section>
      ))}

      <section id="references" className="mt-16 scroll-mt-6 border-t border-line-strong pt-4">
        <h2 className="text-[18px] font-semibold">References</h2>
        {doc.references.length ? (
          <ol className="mt-4 space-y-2 text-[13px] leading-5 text-ink-2">
            {doc.references.map((r) => (
              <li key={r.n} id={`ref-${r.n}`} className="scroll-mt-6">
                <span className="mr-2 font-mono text-ink-3">[{r.n}]</span>
                {r.text}
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-[14px] text-ink-3">No sources are cited.</p>
        )}
      </section>
      {doc.appendices.map((a) => (
        <section key={a.letter} id={`app-${a.letter}`} className="mt-14 scroll-mt-6">
          <h2 className="text-[18px] font-semibold">
            Appendix {a.letter}. {a.title}
          </h2>
          {a.blocks.map((b, i) => (
            <BlockView key={i} b={b} />
          ))}
        </section>
      ))}
    </div>
  );
}
