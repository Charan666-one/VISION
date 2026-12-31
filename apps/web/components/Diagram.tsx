"use client";

import { useEffect, useId, useState } from "react";
import type { DiagramView } from "@/lib/view";

/**
 * A HOLO diagram (Engine Contracts 11; UX spec 10): the Mermaid text HOLO produced, drawn in the
 * browser, with its table equivalent one click away (D9). Mermaid loads only when a diagram is
 * shown. Labels were escaped by HOLO and Mermaid runs in strict mode, so nothing in a label is
 * interpreted as markup.
 */

const CLASSES = [
  "classDef part fill:#131b27,stroke:#62d9f5,stroke-width:1px,color:#f2f5fa",
  "classDef store fill:#0d121b,stroke:#9185f5,stroke-width:1px,color:#f2f5fa",
  "classDef infra fill:#0d121b,stroke:#d8b65e,stroke-width:1px,color:#a1acbd",
  "classDef external fill:#0d121b,stroke:#69778a,stroke-dasharray:4 3,color:#a1acbd",
  "classDef person fill:#0d121b,stroke:#a1acbd,stroke-width:1px,color:#f2f5fa",
  "classDef group fill:#131b27,stroke:#69778a,color:#f2f5fa",
];

let ready: Promise<typeof import("mermaid").default> | null = null;
function loadMermaid() {
  ready ??= import("mermaid").then((m) => {
    m.default.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      themeVariables: {
        background: "#080b12",
        primaryColor: "#131b27",
        primaryTextColor: "#f2f5fa",
        primaryBorderColor: "#62d9f5",
        lineColor: "#69778a",
        secondaryColor: "#0d121b",
        tertiaryColor: "#0d121b",
        edgeLabelBackground: "#080b12",
        fontSize: "14px",
        attributeBackgroundColorOdd: "#131b27",
        attributeBackgroundColorEven: "#0d121b",
      },
      // Natural size, scrolled sideways when wider than the column: shrinking makes labels unreadable.
      flowchart: { curve: "basis", useMaxWidth: false, nodeSpacing: 40, rankSpacing: 60 },
      er: { useMaxWidth: false },
    });
    return m.default;
  });
  return ready;
}

export function Diagram({ d }: { d: DiagramView }) {
  const id = `holo-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [table, setTable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const source = d.er ? d.mermaid : `${d.mermaid}\n${CLASSES.map((c) => `  ${c}`).join("\n")}`;
    loadMermaid()
      .then((m) => m.render(id, source))
      .then((r) => !cancelled && setSvg(r.svg))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [d.mermaid, d.er, id]);

  return (
    <figure className="mt-4 border border-line bg-raised/60" aria-labelledby={`${id}-cap`}>
      <figcaption id={`${id}-cap`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-4 py-2.5">
        <span className="text-[14px] font-medium text-ink">{d.title}</span>
        <span className="font-mono text-[11px] text-ink-3">{d.nodes} nodes · {d.edges} links · drawn by HOLO from the model</span>
        <button type="button" onClick={() => setTable((t) => !t)} aria-pressed={table} className="ml-auto text-[13px] text-cyan underline-offset-4 hover:underline">
          {table ? "Show diagram" : "Show as table"}
        </button>
      </figcaption>
      <p className="sr-only">{d.description}</p>
      {table ? (
        <div className="overflow-x-auto px-4 py-3">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-line-strong text-ink-3">
                {d.table.columns.map((c) => (
                  <th key={c} scope="col" className="label py-2 pr-3 font-normal">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.table.rows.map((r, i) => (
                <tr key={i} className="border-b border-line">
                  {r.map((c, j) => (
                    <td key={j} className={`py-1.5 pr-3 ${j === 3 ? "font-mono text-[11px] text-ink-3" : "text-ink-2"}`}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : error ? (
        <p className="px-4 py-6 text-[13px] text-error">The diagram could not be drawn ({error}). The table has the same content.</p>
      ) : svg ? (
        // Mermaid output in strict mode, from labels HOLO escaped.
        <div className="holo-svg overflow-x-auto px-4 py-4 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-none" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <p className="px-4 py-6 font-mono text-[12px] text-ink-3">Drawing…</p>
      )}
      {!table && <p className="border-t border-line px-4 py-2 text-[12px] text-ink-3">{d.description}</p>}
    </figure>
  );
}
