"use client";

import "@xyflow/react/style.css";
import { useMemo, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { ARCH_EDGES, COMPONENTS, type ArchComponent } from "@/lib/example";
import { EngineTag, EntityKey, ProvenanceMark, btnGhost, btnPrimary, btnSecondary } from "../primitives";

const KIND_LABEL: Record<ArchComponent["kind"], string> = {
  frontend: "Frontend",
  backend_service: "Backend service",
  worker: "Worker",
  ml_model: "ML model",
  data_store: "Data store",
  external_component: "External",
};

type CompNode = Node<{ c: ArchComponent; highlighted: boolean; selected: boolean }, "component">;

/* L0 node: name · main responsibility · status (UX 13) */
function ComponentNode({ data }: NodeProps<CompNode>) {
  const { c, highlighted, selected } = data;
  const external = c.kind === "external_component";
  return (
    <div
      className={`w-[200px] rounded-[2px] border px-3 py-2.5 transition-colors duration-[140ms] ${
        selected
          ? "border-cyan bg-elevated"
          : highlighted
            ? "border-cyan/40 bg-raised"
            : external
              ? "border-dashed border-line-strong bg-canvas"
              : "border-line-strong bg-raised"
      }`}
    >
      <Handle type="target" position={Position.Left} className="!h-1.5 !w-1.5 !min-w-0 !border-0 !bg-ink-3" />
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10.5px] text-ink-3">{c.key}</span>
        <span className="flex items-center gap-1.5">
          {c.status === "stale" && <span className="font-mono text-[10px] text-warning">STALE</span>}
          <ProvenanceMark kind={c.provenance} />
        </span>
      </div>
      <div className="mt-0.5 text-[14px] font-medium leading-5 text-ink">{c.name}</div>
      <div className="mt-0.5 line-clamp-2 text-[12px] leading-[17px] text-ink-2">{c.responsibility}</div>
      <div className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.06em] text-ink-3">{KIND_LABEL[c.kind]}</div>
      <Handle type="source" position={Position.Right} className="!h-1.5 !w-1.5 !min-w-0 !border-0 !bg-ink-3" />
    </div>
  );
}

const nodeTypes = { component: ComponentNode };

const DECISIONS = [
  {
    key: "DEC-001",
    question: "Architecture style",
    options: ["Modular monolith with a background worker", "Separate services per component", "Serverless functions"],
    recommended: 0,
    why: "A team of 3 part-time students; one deployable unit is cheaper and simpler to run. The worker keeps slow PDF and LLM jobs off the request path.",
  },
  {
    key: "DEC-002",
    question: "Backend language",
    options: ["Python", "Node.js (TypeScript)"],
    recommended: 0,
    why: "Two of three team members know Python; PDF and ML libraries are stronger there.",
  },
  {
    key: "DEC-004",
    question: "Question generation approach",
    options: ["Prompting with retrieved note passages (RAG)", "Fine-tuning a model", "Template-based questions without ML"],
    recommended: 0,
    why: "Keeps questions grounded in the student's own notes without training cost. Template-only was considered and is weaker for open questions.",
  },
];

/** Component list, shown nested under "Architecture" in the left region. */
export function ComponentList({ selected, onSelect }: { selected: string | null; onSelect: (k: string) => void }) {
  return (
    <ul className="flex flex-col">
      {COMPONENTS.map((c) => (
        <li key={c.key}>
          <button
            type="button"
            onClick={() => onSelect(c.key)}
            aria-pressed={selected === c.key}
            className={`grid h-7 w-full grid-cols-[14px_56px_1fr] items-center gap-1 rounded-[6px] px-2 text-left text-[13px] transition-colors duration-[80ms] ${
              selected === c.key ? "bg-elevated text-ink" : "text-ink-2 hover:bg-elevated/60 hover:text-ink"
            }`}
          >
            <ProvenanceMark kind={c.provenance} />
            <span className="font-mono text-[10.5px] text-ink-3">{c.key}</span>
            <span className="truncate">{c.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ArchitectureWorkspace({
  selected,
  setSelected,
}: {
  selected: string | null;
  setSelected: (k: string | null) => void;
}) {
  const [layers, setLayers] = useState({ dependency: true, dataflow: true });
  const [view, setView] = useState<"diagram" | "table">("diagram");
  // D14: VISION's recommendation is pre-selected; the user changes only what they disagree with.
  const [choices, setChoices] = useState<Record<string, number>>(() => Object.fromEntries(DECISIONS.map((d) => [d.key, d.recommended])));
  const [submitted, setSubmitted] = useState(false);

  const comp = COMPONENTS.find((c) => c.key === selected) ?? null;
  const connected = useMemo(() => {
    const s = new Set<string>();
    ARCH_EDGES.forEach((e) => {
      if (e.from === selected) s.add(e.to);
      if (e.to === selected) s.add(e.from);
    });
    return s;
  }, [selected]);

  const nodes: CompNode[] = COMPONENTS.map((c) => ({
    id: c.key,
    type: "component",
    position: c.position,
    data: { c, highlighted: connected.has(c.key), selected: c.key === selected },
    ariaLabel: `${c.key} ${c.name}, ${KIND_LABEL[c.kind]}. ${c.responsibility}`,
  }));

  const edges: Edge[] = ARCH_EDGES.filter((e) => layers[e.kind]).map((e) => {
    const on = e.from === selected || e.to === selected;
    const color = on ? "var(--color-cyan)" : "var(--color-ink-3)";
    return {
      id: e.key,
      source: e.from,
      target: e.to,
      label: e.label,
      labelStyle: { fill: on ? "var(--color-ink)" : "var(--color-ink-3)", fontFamily: "var(--font-mono)", fontSize: 10.5 },
      labelBgStyle: { fill: "var(--color-canvas)" },
      labelBgPadding: [4, 2] as [number, number],
      style: { stroke: color, strokeWidth: 1, strokeDasharray: e.kind === "dataflow" ? "4 3" : undefined },
      markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 },
    };
  });

  const recommendedAll = () => setChoices(Object.fromEntries(DECISIONS.map((d) => [d.key, d.recommended])));
  const changed = DECISIONS.filter((d) => choices[d.key] !== d.recommended).length;

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      {/* CENTER */}
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="px-6 pb-24 pt-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <EngineTag code="AT" />
            <EngineTag code="NX" />
            <span className="font-mono text-[12px] tracking-[0.04em] text-cyan">WAITING FOR YOU · CHECKPOINT 3</span>
          </div>
          <h1 className="mt-3 text-[28px] font-semibold leading-[34px]">System architecture</h1>
          <p className="mt-1 max-w-[640px] text-[15px] leading-6 text-ink-2">
            Seven components proposed by ATLAS, connected by NEXUS. Select one to see its interfaces, dependencies, risks and
            evidence.
          </p>

          {/* Toolbar: layers + view toggle */}
          <div className="mt-6 flex flex-wrap items-center gap-3 border-y border-line py-2.5">
            <span className="label text-ink-3">Layers</span>
            {(["dependency", "dataflow"] as const).map((l) => (
              <label key={l} className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-2">
                <input
                  type="checkbox"
                  checked={layers[l]}
                  onChange={() => setLayers((s) => ({ ...s, [l]: !s[l] }))}
                  className="h-3.5 w-3.5 accent-[var(--color-cyan)]"
                />
                <svg width="22" height="6" aria-hidden="true">
                  <line x1="0" y1="3" x2="22" y2="3" stroke="var(--color-ink-3)" strokeDasharray={l === "dataflow" ? "4 3" : undefined} />
                </svg>
                {l === "dependency" ? "Dependencies" : "Data flows"}
              </label>
            ))}
            <div className="ml-auto flex rounded-[6px] border border-line-strong p-0.5" role="group" aria-label="View">
              {(["diagram", "table"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  aria-pressed={view === v}
                  className={`h-7 rounded-[4px] px-3 text-[13px] capitalize transition-colors duration-[80ms] ${
                    view === v ? "bg-elevated text-ink" : "text-ink-3 hover:text-ink"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          {view === "diagram" ? (
            <div className="mt-4 h-[500px] rounded-[10px] border border-line bg-canvas" aria-label="Architecture diagram. Use the Table view for a text alternative.">
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                onNodeClick={(_, n) => setSelected(n.id)}
                onPaneClick={() => setSelected(null)}
                nodesDraggable={false}
                nodesConnectable={false}
                nodesFocusable
                elementsSelectable
                fitView
                fitViewOptions={{ padding: 0.08, minZoom: 0.8 }}
                minZoom={0.5}
                maxZoom={1.6}
                proOptions={{ hideAttribution: true }}
              >
                <Background gap={24} size={1} color="rgba(242,245,250,0.06)" />
                <Controls showInteractive={false} position="bottom-right" />
              </ReactFlow>
            </div>
          ) : (
            <TableView selected={selected} onSelect={setSelected} />
          )}

          {/* Checkpoint 3: key decisions */}
          <section aria-labelledby="dec-h" className="mt-12">
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 id="dec-h" className="text-[16px] font-semibold leading-6">
                Key decisions
              </h2>
              <span className="text-[13px] text-ink-3">VISION&apos;s recommendations are pre-selected. Change any you disagree with.</span>
              {changed > 0 && (
                <button type="button" onClick={recommendedAll} className={`${btnGhost} ml-auto`}>
                  Reset to recommendations
                </button>
              )}
            </div>
            <ul className="mt-3 border-t border-line">
              {DECISIONS.map((d) => (
                <li key={d.key} className="grid grid-cols-1 gap-4 border-b border-line py-5 md:grid-cols-[220px_1fr]">
                  <div>
                    <EntityKey k={d.key} />
                    <p className="mt-2 text-[15px] font-semibold leading-6">{d.question}</p>
                  </div>
                  <fieldset>
                    <legend className="sr-only">{d.question}</legend>
                    <div className="flex flex-col gap-1.5">
                      {d.options.map((o, i) => (
                        <label
                          key={o}
                          className={`flex cursor-pointer items-center gap-3 rounded-[6px] border px-3 py-2 text-[14px] transition-colors duration-[80ms] ${
                            choices[d.key] === i ? "border-cyan/60 bg-elevated text-ink" : "border-line text-ink-2 hover:border-line-strong"
                          }`}
                        >
                          <input
                            type="radio"
                            name={d.key}
                            checked={choices[d.key] === i}
                            onChange={() => setChoices((c) => ({ ...c, [d.key]: i }))}
                            className="accent-[var(--color-cyan)]"
                          />
                          {o}
                          {i === d.recommended && <span className="ml-auto font-mono text-[11px] tracking-[0.04em] text-cyan">RECOMMENDED</span>}
                        </label>
                      ))}
                    </div>
                    <p className="mt-2 text-[13px] leading-5 text-ink-3">{d.why}</p>
                  </fieldset>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <button
                type="button"
                className={btnPrimary}
                onClick={() => setSubmitted(true)}
              >
                {changed === 0 ? "Accept all recommendations" : "Record decisions"}
              </button>
              <span className="text-[13px] text-ink-3" role="status">
                {submitted
                  ? "Recorded in the decision log. In the product, EVOLVE now prepares alternatives (Checkpoint 4)."
                  : changed === 0
                    ? "All recommendations selected"
                    : `${changed} changed from the recommendation · VERITAS will flag any conflict as a risk`}
              </span>
            </div>
          </section>
        </div>
      </div>

      {/* RIGHT: inspector with progressive disclosure */}
      <aside aria-label="Inspector" className="hidden w-[360px] shrink-0 overflow-y-auto border-l border-line bg-raised lg:block">
        {comp ? <ComponentInspector c={comp} /> : (
          <div className="p-6">
            <p className="label text-ink-3">Inspector</p>
            <p className="mt-3 text-[14px] leading-[22px] text-ink-2">Select a component on the canvas or in the list.</p>
          </div>
        )}
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function ComponentInspector({ c }: { c: ArchComponent }) {
  const deps = ARCH_EDGES.filter((e) => e.from === c.key || e.to === c.key);
  const name = (k: string) => COMPONENTS.find((x) => x.key === k)?.name ?? k;
  return (
    <div>
      {/* L0 */}
      <div className="border-b border-line p-5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[12px] text-cyan">{c.key}</span>
          <span className="label text-ink-3">{KIND_LABEL[c.kind]}</span>
        </div>
        <h2 className="mt-3 text-[18px] font-semibold leading-[26px]">{c.name}</h2>
        <p className="mt-2 text-[14px] leading-[22px] text-ink-2">{c.responsibility}</p>
        <div className="mt-3 flex items-center gap-4">
          <ProvenanceMark kind={c.provenance} withLabel />
          <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-3">{c.status}</span>
        </div>
      </div>

      {/* L1 */}
      <InspectorGroup title="Interfaces" items={c.interfaces} empty="No interfaces" />
      <div className="border-b border-line p-5">
        <p className="label text-ink-3">Dependencies & data flows</p>
        <ul className="mt-3 flex flex-col gap-1.5 text-[13px] leading-5 text-ink-2">
          {deps.map((e) => (
            <li key={e.key} className="grid grid-cols-[58px_1fr] gap-2">
              <span className="font-mono text-[11px] text-ink-3">{e.key}</span>
              <span>
                {e.from === c.key ? `→ ${name(e.to)}` : `← ${name(e.from)}`}{" "}
                <span className="text-ink-3">({e.label})</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <InspectorGroup title="Technologies" items={c.technologies} empty="None (external component)" />
      <InspectorGroup title="Related requirements" items={c.requirements} empty="None" />

      {/* L2: investigate */}
      <Disclosure title={`Risks · ${c.risks.length}`}>
        {c.risks.length === 0 ? (
          <p className="text-[13px] text-ink-3">No risks recorded.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {c.risks.map((r) => (
              <li key={r.key} className="text-[13px] leading-5 text-ink-2">
                <span className="mr-2 font-mono text-[11px] text-ink-3">{r.key}</span>
                {r.text}
                <span className={`ml-2 font-mono text-[11px] ${r.score >= 15 ? "text-error" : "text-ink-3"}`}>
                  score {r.score}
                  {r.score >= 15 ? " · high" : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Disclosure>
      <Disclosure title={`Evidence · ${c.evidence.length}`}>
        {c.evidence.length === 0 ? (
          <p className="text-[13px] text-ink-3">No evidence linked.</p>
        ) : (
          c.evidence.map((e) => (
            <blockquote key={e.key} className="border-l border-line-strong pl-3 text-[13px] leading-5 text-ink-2">
              <span className="mb-1 block font-mono text-[11px] text-ink-3">{e.key} · illustrative excerpt</span>
              {e.text}
            </blockquote>
          ))
        )}
      </Disclosure>
      <Disclosure title="Decision record">
        {c.decision ? (
          <p className="text-[13px] leading-5 text-ink-2">
            <span className="mr-2 font-mono text-[11px] text-ink-3">{c.decision.key}</span>
            {c.decision.text}
          </p>
        ) : (
          <p className="text-[13px] text-ink-3">No decision specific to this component.</p>
        )}
      </Disclosure>

      <p className="p-5 text-[12px] leading-[18px] text-ink-3">
        Changes to a proposed component are made at this checkpoint. Confirmed components can only receive suggested changes.
      </p>
    </div>
  );
}

function InspectorGroup({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <div className="border-b border-line p-5">
      <p className="label text-ink-3">{title}</p>
      {items.length === 0 ? (
        <p className="mt-3 text-[13px] text-ink-3">{empty}</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-1.5 text-[13px] leading-5 text-ink-2">
          {items.map((i) => {
            const [key, ...rest] = i.split(" ");
            return (
              <li key={i} className="grid grid-cols-[58px_1fr] gap-2">
                <span className="font-mono text-[11px] text-ink-3">{key}</span>
                <span>{rest.join(" ")}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Disclosure({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group border-b border-line">
      <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-[13px] text-ink-2 hover:text-ink">
        <span className="label">{title}</span>
        <span aria-hidden="true" className="font-mono text-[12px] text-ink-3 transition-transform duration-[140ms] group-open:rotate-90">
          ›
        </span>
      </summary>
      <div className="px-5 pb-4">{children}</div>
    </details>
  );
}

/* Text/table alternative for every diagram (D9, UX 14) */
function TableView({ selected, onSelect }: { selected: string | null; onSelect: (k: string) => void }) {
  const name = (k: string) => COMPONENTS.find((x) => x.key === k)?.name ?? k;
  return (
    <div className="mt-4 grid grid-cols-1 gap-8">
      <table className="w-full border-collapse text-left text-[13px]">
        <caption className="label pb-2 text-left text-ink-3">Components</caption>
        <thead>
          <tr className="border-y border-line-strong text-ink-3">
            <th scope="col" className="py-2 pr-3 font-mono text-[11px] font-normal">KEY</th>
            <th scope="col" className="py-2 pr-3 font-normal">Name</th>
            <th scope="col" className="py-2 pr-3 font-normal">Kind</th>
            <th scope="col" className="py-2 pr-3 font-normal">Responsibility</th>
            <th scope="col" className="py-2 font-normal">Status</th>
          </tr>
        </thead>
        <tbody>
          {COMPONENTS.map((c) => (
            <tr key={c.key} className={`border-b border-line ${selected === c.key ? "bg-elevated" : ""}`}>
              <td className="py-2.5 pr-3">
                <EntityKey k={c.key} onClick={() => onSelect(c.key)} active={selected === c.key} />
              </td>
              <td className="py-2.5 pr-3 text-ink">{c.name}</td>
              <td className="py-2.5 pr-3 text-ink-2">{KIND_LABEL[c.kind]}</td>
              <td className="py-2.5 pr-3 text-ink-2">{c.responsibility}</td>
              <td className="py-2.5 font-mono text-[11px] uppercase text-ink-3">{c.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="w-full border-collapse text-left text-[13px]">
        <caption className="label pb-2 text-left text-ink-3">Dependencies and data flows</caption>
        <thead>
          <tr className="border-y border-line-strong text-ink-3">
            <th scope="col" className="py-2 pr-3 font-mono text-[11px] font-normal">KEY</th>
            <th scope="col" className="py-2 pr-3 font-normal">From</th>
            <th scope="col" className="py-2 pr-3 font-normal">To</th>
            <th scope="col" className="py-2 pr-3 font-normal">Type</th>
            <th scope="col" className="py-2 font-normal">Carries</th>
          </tr>
        </thead>
        <tbody>
          {ARCH_EDGES.map((e) => (
            <tr key={e.key} className="border-b border-line">
              <td className="py-2.5 pr-3 font-mono text-[11px] text-ink-3">{e.key}</td>
              <td className="py-2.5 pr-3 text-ink">{name(e.from)}</td>
              <td className="py-2.5 pr-3 text-ink">{name(e.to)}</td>
              <td className="py-2.5 pr-3 text-ink-2">{e.kind === "dependency" ? "Dependency" : "Data flow"}</td>
              <td className="py-2.5 text-ink-2">{e.label}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
