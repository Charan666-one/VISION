"use client";

import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { decideCp3Action } from "@/app/actions";
import type { ActionResult, ArchitectureView, DecisionView, EngineRun, ProjectView, Ref } from "@/lib/view";
import { EngineTag, FormError, StatusLabel, btnPrimary, btnSecondary } from "../primitives";
import { Diagram } from "../Diagram";

/**
 * Checkpoint 3 · Key decisions, and the architecture it rests on (Workflow Spec 5.1; UX spec 8.3).
 * Every decision shows its options, the criteria with QUANTUM's weights, the 0–10 scores and the
 * weighted totals computed in code; the recommended option is pre-selected and the user can choose
 * another. The architecture view lists components, interfaces, data, infrastructure, dependencies
 * and data flows, summary first, with detail one click away. Nothing here is example data.
 */

export const DECISIONS_INDEX = [
  { anchor: "summary", label: "Effort & cost" },
  { anchor: "decisions", label: "Key decisions" },
  { anchor: "cp3-questions", label: "Open questions" },
];
export const ARCHITECTURE_INDEX = [
  { anchor: "components", label: "Components" },
  { anchor: "interfaces", label: "Interfaces" },
  { anchor: "data", label: "Data" },
  { anchor: "infrastructure", label: "Infrastructure" },
  { anchor: "relations", label: "Dependencies & flows" },
];

export function AreaIndex({ entries }: { entries: { anchor: string; label: string }[] }) {
  return (
    <ol className="flex flex-col">
      {entries.map((e, i) => (
        <li key={e.anchor}>
          <a href={`#${e.anchor}`} className="grid h-7 grid-cols-[22px_1fr] items-center rounded-[6px] px-2 text-[13px] text-ink-2 hover:bg-elevated/60 hover:text-ink">
            <span className="font-mono text-[10.5px] text-ink-3">{String(i + 1).padStart(2, "0")}</span>
            <span className="truncate">{e.label}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}

const STAGE_RUNNING = (view: ProjectView) =>
  (view.workflow.state === "Architect" || view.workflow.state === "MapAndQuantify") && (view.workflow.status === "running" || view.workflow.status === "queued");

const DECIDED_BY: Record<string, string> = { accepted_recommendation: "you accepted the recommendation", user_override: "you chose another option", user_choice: "your choice" };

// ---------------------------------------------------------------- Key decisions (Checkpoint 3)

export function KeyDecisions({ view, waiting }: { view: ProjectView; waiting: boolean }) {
  const a = view.architecture;
  const running = STAGE_RUNNING(view);
  const [choices, setChoices] = useState<Record<string, string>>(() =>
    Object.fromEntries(a.decisions.map((d) => [d.key, d.chosen ?? d.recommended ?? ""]).filter(([, v]) => v)),
  );
  const [dialog, setDialog] = useState(false);
  const overrides = a.decisions.filter((d) => d.recommended && choices[d.key] && choices[d.key] !== d.recommended);
  const unchosen = a.decisions.filter((d) => !choices[d.key]);
  const shown = [...a.decisions.map((d) => d.key), a.effort?.key, a.monthlyCost?.key].filter((k): k is string => !!k);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[960px] px-6 pb-24 pt-8">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <EngineTag code="AT" />
            <EngineTag code="QT" />
            {waiting ? (
              <StatusLabel tone="cyan">Checkpoint 3 · waiting for you</StatusLabel>
            ) : a.decided ? (
              <StatusLabel tone="muted">Checkpoint 3 · decided</StatusLabel>
            ) : running ? (
              <StatusLabel tone="cyan">Designing</StatusLabel>
            ) : null}
          </div>
          <h1 className="mt-4 font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em]">Key decisions</h1>
          <p className="mt-3 max-w-[680px] text-[15px] leading-6 text-ink-2">
            The choices the architecture depends on. ATLAS set out the options and criteria; QUANTUM weighed the criteria for your team and scored each option. The totals are computed, not guessed. The decision is yours.
          </p>

          {running && <Runs runs={a.runs} />}

          <section id="summary" aria-labelledby="summary-h" className="mt-10 scroll-mt-6 border-y border-line-strong py-6">
            <h2 id="summary-h" className="label text-ink-3">Effort & running cost</h2>
            {a.effort || a.monthlyCost ? (
              <div className="mt-4 grid gap-8 sm:grid-cols-3">
                {a.effort && <Figure label="Effort to build" r={a.effort} unit="h" note={`expected ${a.effort.expected} h`} />}
                {a.available && <Figure label="Your available time" r={a.available} unit="h" note={`over ${a.available.weeks} weeks`} />}
                {a.monthlyCost && <Figure label="Running cost" r={a.monthlyCost} unit={a.monthlyCost.unit.replace("/month", "")} note="per month" />}
              </div>
            ) : (
              <Empty running={running}>No estimates yet.</Empty>
            )}
            {a.effort?.notes && <p className="mt-4 max-w-[760px] font-mono text-[12px] leading-5 text-ink-3">{a.effort.notes}</p>}
          </section>

          <Section id="decisions" n={1} title={`Decisions (${a.decisions.length})`}>
            {a.decisions.length === 0 ? (
              <Empty running={running}>ATLAS has not set out any decisions yet.</Empty>
            ) : (
              <div className="flex flex-col gap-10">
                {a.decisions.map((d) => (
                  <Decision key={d.key} d={d} chosen={choices[d.key] ?? null} editable={waiting} onChoose={(o) => setChoices((c) => ({ ...c, [d.key]: o }))} />
                ))}
              </div>
            )}
          </Section>

          <Section id="cp3-questions" n={2} title="Open questions for this checkpoint">
            {a.questions.length === 0 ? (
              <Empty running={running}>No questions were raised for Checkpoint 3.</Empty>
            ) : (
              <ul className="border-t border-line">
                {a.questions.map((q) => (
                  <li key={q.key} className="border-b border-line px-2 py-3 text-[14px] leading-[22px] text-ink-2">
                    <span className="mr-2 font-mono text-[12px] text-ink-3">{q.key}</span>
                    {q.question}
                    <span className="mt-0.5 block font-mono text-[11px] text-ink-3">raised by {q.raisedBy.split(" ")[0]} · {q.state}</span>
                  </li>
                ))}
              </ul>
            )}
            {a.questions.length > 0 && <p className="mt-3 text-[13px] text-ink-3">They stay open and are listed in §28. Answering them here comes with a later version.</p>}
          </Section>
        </div>
      </div>

      {waiting && a.decisions.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line-strong bg-elevated px-6 py-3" role="region" aria-label="Checkpoint 3 decision">
          <span className="h-2 w-2 rounded-full bg-cyan" aria-hidden="true" />
          <span className="text-[14px] text-ink">Checkpoint 3 · Key decisions</span>
          <span className="text-[13px] text-ink-3">
            {unchosen.length ? `${unchosen.length} without a choice` : overrides.length ? `${overrides.length} differ from the recommendation` : "all as recommended"}
          </span>
          <span className="ml-auto flex flex-wrap gap-2">
            <button type="button" className={btnSecondary} disabled title="Adding your own option needs ATLAS to describe it and a refresh of the analysis; it comes in a later version">
              Add your own option
            </button>
            <button
              type="button"
              className={btnSecondary}
              disabled={a.decisions.every((d) => !d.recommended || choices[d.key] === d.recommended)}
              onClick={() => setChoices(Object.fromEntries(a.decisions.map((d) => [d.key, d.recommended ?? choices[d.key] ?? ""]).filter(([, v]) => v)))}
            >
              Reset to recommendations
            </button>
            <button type="button" className={btnPrimary} disabled={unchosen.length > 0} onClick={() => setDialog(true)}>
              Confirm decisions
            </button>
          </span>
        </div>
      )}
      {dialog && <DecisionDialog projectId={view.id} decisions={a.decisions} choices={choices} shown={shown} onClose={() => setDialog(false)} />}
    </div>
  );
}

function Decision({ d, chosen, editable, onChoose }: { d: DecisionView; chosen: string | null; editable: boolean; onChoose: (option: string) => void }) {
  const best = Math.max(...d.options.map((o) => o.total ?? -1));
  return (
    <article aria-labelledby={`${d.key}-q`}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-mono text-[12px] text-ink-3">{d.key}</span>
        <h3 id={`${d.key}-q`} className="text-[17px] font-medium leading-6 text-ink">{d.question}</h3>
      </div>
      {d.rationale && <p className="mt-2 max-w-[760px] text-[14px] leading-[22px] text-ink-2">{d.rationale}</p>}
      {d.constrainedBy.length > 0 && (
        <p className="mt-1 text-[13px] text-ink-3">
          Constrained by{" "}
          {d.constrainedBy.map((c, i) => (
            <span key={c.key} title={c.name.replace(/\.$/, "")} className="font-mono text-[12px]">
              {c.key}
              {i < d.constrainedBy.length - 1 ? ", " : ""}
            </span>
          ))}
        </p>
      )}
      <fieldset className="mt-4" disabled={!editable}>
        <legend className="sr-only">Options for {d.key}</legend>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-line-strong text-ink-3">
                <th scope="col" className="label py-2 pr-3 font-normal">Option</th>
                {d.criteria.map((c) => (
                  <th key={c.key} scope="col" className="py-2 pr-3 text-right font-normal" title={c.description}>
                    <span className="label block">{c.name}</span>
                    <span className="font-mono text-[11px]">{c.weight === null ? "no weight" : `weight ${c.weight.toFixed(2)}`}</span>
                  </th>
                ))}
                <th scope="col" className="py-2 text-right font-normal">
                  <span className="label block">Weighted</span>
                  <span className="font-mono text-[11px]">out of 10</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {d.options.map((o) => {
                const isChosen = chosen === o.key;
                return (
                  <tr key={o.key} className={`border-b border-line align-top ${isChosen ? "bg-cyan/[0.06]" : ""}`}>
                    <td className="py-3 pr-3">
                      <label className="flex cursor-pointer items-start gap-3">
                        <input type="radio" name={d.key} value={o.key} checked={isChosen} onChange={() => onChoose(o.key)} className="mt-1 accent-cyan" />
                        <span>
                          <span className="text-ink">{o.name}</span>
                          {d.recommended === o.key && <span className="ml-2 font-mono text-[11px] uppercase tracking-[0.04em] text-cyan">recommended</span>}
                          <span className="mt-0.5 block text-[13px] leading-5 text-ink-2">{o.description}</span>
                          <span className="mt-0.5 block font-mono text-[11px] text-ink-3">
                            {o.key} · {o.maturity} · learning cost {o.learningCost}{o.license ? ` · ${o.license}` : ""}
                          </span>
                        </span>
                      </label>
                    </td>
                    {d.criteria.map((c) => {
                      const s = o.scores[c.key];
                      return (
                        <td key={c.key} className="py-3 pr-3 text-right font-mono tabular text-ink-2" title={s?.justification}>
                          {s ? s.value : "–"}
                        </td>
                      );
                    })}
                    <td className={`py-3 text-right font-mono tabular ${o.total !== null && o.total === best ? "text-ink" : "text-ink-2"}`}>{o.total ?? "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </fieldset>
      <details className="mt-2 text-[13px] text-ink-2">
        <summary className="cursor-pointer text-ink-3 hover:text-ink-2">Why these scores</summary>
        <ul className="mt-2 flex flex-col gap-1 pl-1">
          {d.options.flatMap((o) =>
            d.criteria
              .filter((c) => o.scores[c.key])
              .map((c) => (
                <li key={`${o.key}-${c.key}`}>
                  <span className="font-mono text-[11px] text-ink-3">{o.name} · {c.name} · {o.scores[c.key]!.value}</span> {o.scores[c.key]!.justification}
                </li>
              )),
          )}
        </ul>
        {d.scoringNote && <p className="mt-2 font-mono text-[11px] text-ink-3">{d.scoringNote}</p>}
      </details>
      {d.chosen && d.decidedBy && (
        <p className="mt-2 text-[13px] text-ink-2">
          Decided: {d.options.find((o) => o.key === d.chosen)?.name ?? d.chosen} ({DECIDED_BY[d.decidedBy] ?? d.decidedBy}).
        </p>
      )}
    </article>
  );
}

function DecisionDialog({ projectId, decisions, choices, shown, onClose }: { projectId: string; decisions: DecisionView[]; choices: Record<string, string>; shown: string[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  useLayoutEffect(() => {
    ref.current?.showModal();
  }, []);
  const go = () =>
    start(async () => {
      const r: ActionResult = await decideCp3Action(projectId, choices, shown);
      setError(r.ok ? null : r.error);
      if (r.ok) ref.current?.close();
    });
  const overrides = decisions.filter((d) => d.recommended && choices[d.key] !== d.recommended);
  const name = (d: DecisionView, k: string | null) => d.options.find((o) => o.key === k)?.name ?? k ?? "";
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="cp3-title" className="m-auto w-[min(560px,calc(100vw-32px))] rounded-[10px] border border-line-strong bg-elevated p-0 text-ink shadow-[0_24px_64px_rgba(0,0,0,0.5)] backdrop:bg-canvas/70 backdrop:backdrop-blur-[4px]">
      <div className="p-6">
        <p className="label text-ink-3">Checkpoint 3</p>
        <h2 id="cp3-title" className="mt-2 text-[20px] font-semibold leading-7">Confirm the key decisions?</h2>
        <ul className="mt-4 flex flex-col gap-1.5 text-[14px] leading-[22px]">
          {decisions.map((d) => (
            <li key={d.key} className="grid grid-cols-[72px_1fr]">
              <span className="font-mono text-[12px] leading-[22px] text-ink-3">{d.key}</span>
              <span className="text-ink">{name(d, choices[d.key] ?? null)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[14px] leading-[22px] text-ink-2">
          Your choices become part of the blueprint. EVOLVE then proposes an alternative architecture and improvements, each with the impact VISION computes, for you to review at Checkpoint 4.
        </p>
        {overrides.length > 0 && (
          <p className="mt-3 border-l-2 border-warning pl-3 text-[14px] leading-[22px] text-ink-2">
            {overrides.map((d) => `${d.key}: you chose ${name(d, choices[d.key] ?? null)} over the recommended ${name(d, d.recommended)}`).join(". ")}. That is your call, and it is recorded in the decision log.
          </p>
        )}
        <FormError message={error} />
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-6 py-4">
        <button type="button" className={btnSecondary} onClick={() => ref.current?.close()}>
          Keep reviewing
        </button>
        <button type="button" disabled={pending} className={btnPrimary} onClick={go}>
          {pending ? "Working…" : "Confirm decisions"}
        </button>
      </div>
    </dialog>
  );
}

// ---------------------------------------------------------------- Architecture

export function ArchitectureDesign({ view }: { view: ProjectView }) {
  const a = view.architecture;
  const running = STAGE_RUNNING(view);
  const built = a.components.filter((c) => !c.external);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[960px] px-6 pb-24 pt-8">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <EngineTag code="AT" />
          <EngineTag code="NX" />
          {running && <StatusLabel tone="cyan">Designing</StatusLabel>}
        </div>
        <h1 className="mt-4 font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em]">Architecture</h1>
        <p className="mt-3 max-w-[680px] text-[15px] leading-6 text-ink-2">
          The system as designed: what each part is responsible for, how the parts talk, what data they keep and where they run. ATLAS designed it; NEXUS mapped how the parts depend on each other. A design, not code.
        </p>
        <p className="mt-4 font-mono text-[12px] text-ink-3">
          {built.length} components to build · {a.components.length - built.length} external · {a.interfaces.length} interfaces · {a.entities.length} data entities · {a.dependencies.length} dependencies · {a.flows.length} data flows
        </p>
        {running && <Runs runs={a.runs} />}

        <Section id="components" n={1} title="Components">
          <Diagrams of={a} ids={["architecture"]} />
          {a.components.length === 0 ? (
            <Empty running={running}>No components yet.</Empty>
          ) : (
            <ul className="border-t border-line">
              {a.components.map((c) => (
                <li key={c.key} className="border-b border-line py-4">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-mono text-[12px] text-ink-3">{c.key}</span>
                    <span className="text-[15px] font-medium text-ink">{c.name}</span>
                    <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-ink-3">{c.external ? "external" : c.kind.replace(/_/g, " ")}</span>
                    {c.effort && <span className="ml-auto font-mono text-[12px] text-ink-2 tabular">{c.effort.low}–{c.effort.high} h</span>}
                  </div>
                  <p className="mt-1 max-w-[760px] text-[14px] leading-[22px] text-ink-2">{c.purpose}</p>
                  <details className="mt-1 text-[13px]">
                    <summary className="cursor-pointer text-ink-3 hover:text-ink-2">Details</summary>
                    <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-[160px_1fr]">
                      {c.responsibilities.length > 0 && <Row k="Responsibilities" v={c.responsibilities.join(" · ")} />}
                      {c.implements.length > 0 && <Row k="Implements" v={refs(c.implements)} />}
                      {c.refines.length > 0 && <Row k="Refines" v={refs(c.refines)} />}
                      {c.hostedOn.length > 0 && <Row k="Runs on" v={refs(c.hostedOn)} />}
                      {c.effort && <Row k="Effort" v={`${c.effort.low}–${c.effort.likely}–${c.effort.high} h (low, most likely, high)`} />}
                    </dl>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="interfaces" n={2} title="Interfaces">
          {a.interfaces.length === 0 ? (
            <Empty running={running}>No interfaces yet.</Empty>
          ) : (
            <ul className="border-t border-line">
              {a.interfaces.map((i) => (
                <li key={i.key} className="border-b border-line py-4">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-mono text-[12px] text-ink-3">{i.key}</span>
                    <span className="text-[15px] font-medium text-ink">{i.name}</span>
                    <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-ink-3">{i.style}</span>
                  </div>
                  <p className="mt-1 text-[13px] text-ink-2">
                    Provided by {i.provider.name}
                    {i.consumers.length ? `; used by ${i.consumers.map((c) => c.name).join(", ")}` : ""}
                  </p>
                  <details className="mt-1 text-[13px]">
                    <summary className="cursor-pointer text-ink-3 hover:text-ink-2">{i.operations.length} operation{i.operations.length === 1 ? "" : "s"}</summary>
                    <ul className="mt-2 flex flex-col gap-2">
                      {i.operations.map((o) => (
                        <li key={o.name} className="border-l border-line-strong pl-3">
                          <span className="text-ink">{o.name}</span>
                          <span className="text-ink-2"> · {o.purpose}</span>
                          <span className="block font-mono text-[11px] leading-5 text-ink-3">
                            in: {o.inputs} · out: {o.outputs}{o.errors ? ` · errors: ${o.errors}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="data" n={3} title="Data">
          <Diagrams of={a} ids={["data-model"]} />
          {a.entities.length === 0 ? (
            <Empty running={running}>No data design yet.</Empty>
          ) : (
            <>
              <ul className="border-t border-line">
                {a.entities.map((e) => (
                  <li key={e.key} className="border-b border-line py-4">
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <span className="font-mono text-[12px] text-ink-3">{e.key}</span>
                      <span className="text-[15px] font-medium text-ink">{e.name}</span>
                    </div>
                    <p className="mt-1 text-[14px] leading-[22px] text-ink-2">{e.description}</p>
                    <details className="mt-1 text-[13px]">
                      <summary className="cursor-pointer text-ink-3 hover:text-ink-2">{e.attributes.length} attributes{e.associations.length ? ` · ${e.associations.length} associations` : ""}</summary>
                      <table className="mt-2 w-full max-w-[640px] border-collapse text-left">
                        <tbody>
                          {e.attributes.map((t) => (
                            <tr key={t.name} className="border-b border-line">
                              <td className="py-1.5 pr-3 font-mono text-[12px] text-ink">{t.name}{e.identifier.includes(t.name) ? " ◆" : ""}</td>
                              <td className="py-1.5 pr-3 font-mono text-[12px] text-ink-3">{t.type}{t.required ? "" : " · optional"}</td>
                              <td className="py-1.5 text-ink-2">{t.description ?? ""}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {e.identifier.length > 0 && <p className="mt-1 font-mono text-[11px] text-ink-3">◆ identifies a record</p>}
                      {e.associations.map((s) => (
                        <p key={s.target.key} className="mt-1 text-ink-2">
                          → {s.target.name} <span className="font-mono text-[11px] text-ink-3">{s.cardinality.replace(/_/g, " ")}</span>{s.description ? ` · ${s.description}` : ""}
                        </p>
                      ))}
                    </details>
                  </li>
                ))}
              </ul>
              {a.stores.length > 0 && (
                <dl className="mt-6 flex flex-col gap-3">
                  {a.stores.map((s) => (
                    <div key={s.key}>
                      <dt className="text-[14px] text-ink">
                        <span className="mr-2 font-mono text-[12px] text-ink-3">{s.key}</span>
                        {s.name} <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-ink-3">{s.kind.replace(/_/g, " ")}</span>
                      </dt>
                      <dd className="mt-0.5 text-[13px] leading-5 text-ink-2">
                        Holds {s.holds.map((h) => h.name).join(", ") || "nothing yet"}
                        {s.usedBy.length ? `; used by ${s.usedBy.map((u) => u.name).join(", ")}` : ""}. {s.rationale}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </>
          )}
        </Section>

        <Section id="infrastructure" n={4} title="Infrastructure">
          {a.infrastructure.length === 0 ? (
            <Empty running={running}>No infrastructure yet.</Empty>
          ) : (
            <ul className="border-t border-line">
              {a.infrastructure.map((i) => (
                <li key={i.key} className="border-b border-line py-4">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-mono text-[12px] text-ink-3">{i.key}</span>
                    <span className="text-[15px] font-medium text-ink">{i.name}</span>
                    <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-ink-3">{i.kind.replace(/_/g, " ")}</span>
                    {i.cost && <span className="ml-auto font-mono text-[12px] text-ink-2 tabular">{i.cost.low}–{i.cost.high} {i.cost.unit}</span>}
                  </div>
                  <p className="mt-1 text-[14px] leading-[22px] text-ink-2">{i.description}{i.sizing ? ` ${i.sizing}` : ""}</p>
                  {i.hosts.length > 0 && <p className="mt-1 text-[13px] text-ink-3">Runs {i.hosts.map((h) => h.name).join(", ")}</p>}
                  {i.cost?.notes && <p className="mt-1 font-mono text-[11px] text-ink-3">{i.cost.notes}</p>}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="relations" n={5} title="Dependencies & data flows">
          {a.dependencies.length === 0 && a.flows.length === 0 ? (
            <Empty running={running}>NEXUS has not mapped the relations yet.</Empty>
          ) : (
            <>
              <Diagrams of={a} ids={["dependencies"]} />
              <h3 className="label mt-6 text-ink-3">Dependencies</h3>
              <table className="mt-2 w-full border-collapse text-left text-[14px]">
                <thead>
                  <tr className="border-b border-line-strong text-ink-3">
                    <th scope="col" className="label py-2 pr-3 font-normal">From</th>
                    <th scope="col" className="label py-2 pr-3 font-normal">Depends on</th>
                    <th scope="col" className="label py-2 pr-3 font-normal">Kind</th>
                    <th scope="col" className="label py-2 font-normal">Why</th>
                  </tr>
                </thead>
                <tbody>
                  {a.dependencies.map((d) => (
                    <tr key={d.key} className="border-b border-line align-top">
                      <td className="py-2 pr-3 text-ink">{d.from.name}</td>
                      <td className="py-2 pr-3 text-ink">{d.to.name}</td>
                      <td className="py-2 pr-3 font-mono text-[12px] text-ink-3">{d.kind} · {d.strength}</td>
                      <td className="py-2 text-[13px] text-ink-2">{d.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Diagrams of={a} ids={["data-flows"]} />
              <h3 className="label mt-6 text-ink-3">Data flows</h3>
              <ul className="mt-2 border-t border-line">
                {a.flows.map((f) => (
                  <li key={f.key} className="border-b border-line py-2.5 text-[14px]">
                    <span className="text-ink">{f.from.name} → {f.to.name}</span>
                    {f.sensitive && <span className="ml-2 font-mono text-[11px] uppercase tracking-[0.04em] text-warning">sensitive</span>}
                    <span className="block text-[13px] leading-5 text-ink-2">
                      {f.description}
                      {f.carries.length ? ` Carries ${f.carries.map((c) => c.name).join(", ")}.` : ""}
                    </span>
                    {(f.trigger || f.frequency) && <span className="block font-mono text-[11px] text-ink-3">{[f.trigger, f.frequency].filter(Boolean).join(" · ")}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- shared

/** HOLO's diagrams for a section, including the parts of a diagram split for size. */
function Diagrams({ of, ids }: { of: ArchitectureView; ids: string[] }) {
  const ds = of.diagrams.filter((d) => ids.some((id) => d.id === id || d.id.startsWith(`${id}-`)));
  return (
    <div className="mb-6">
      {ds.map((d) => (
        <Diagram key={d.id} d={d} />
      ))}
    </div>
  );
}

const refs = (rs: Ref[]) => rs.map((r) => `${r.key} ${r.name}`).join(" · ");

function Row({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt className="label text-ink-3">{k}</dt>
      <dd className="text-ink-2">{v}</dd>
    </>
  );
}

export function Runs({ runs }: { runs: EngineRun[] }) {
  const LABEL: Record<string, string> = {
    decompose: "Breaking the system into components",
    interfaces_and_data: "Designing interfaces and data",
    technology_and_decisions: "Setting out technology decisions",
    infrastructure_and_narratives: "Planning infrastructure and writing sections 13–21",
    relations: "Mapping dependencies and data flows",
    estimates_and_scoring: "Estimating effort and cost, and scoring the decisions",
    alternative_architecture: "Looking for an alternative architecture",
    enhancements: "Suggesting enhancements",
    impact_reports: "Computing the impact of each proposal",
    summaries: "Summarising the impact and writing sections 24–25",
  };
  return (
    <ol className="mt-8 flex flex-col gap-2 border-t border-line pt-4" aria-live="polite">
      {runs.map((r) => (
        <li key={`${r.engine}.${r.task}`} className="grid grid-cols-[16px_1fr] items-baseline gap-2 text-[14px]">
          <span aria-hidden="true" className={r.status === "succeeded" ? "text-success" : r.status === "failed" ? "text-error" : r.status === "running" ? "text-cyan" : "text-ink-3"}>
            {r.status === "succeeded" ? "✓" : r.status === "failed" ? "×" : r.status === "running" ? "●" : "○"}
          </span>
          <span className={r.status === "queued" ? "text-ink-3" : "text-ink"}>
            {LABEL[r.task] ?? r.task}
            {r.steps.at(-1) && <span className="ml-2 font-mono text-[12px] text-ink-3">{r.steps.at(-1)!.label}</span>}
            {r.status === "failed" && r.error && <span className="ml-2 font-mono text-[12px] text-error">{r.error}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function Figure({ label, r, unit, note }: { label: string; r: { low: number; likely: number; high: number }; unit: string; note: string }) {
  return (
    <div>
      <p className="label text-ink-3">{label}</p>
      <p className="mt-2 font-mono text-[22px] text-ink tabular">
        {r.low}–{r.high} <span className="text-[14px] text-ink-3">{unit}</span>
      </p>
      <p className="mt-1 font-mono text-[12px] text-ink-3">most likely {r.likely} {unit} · {note}</p>
    </div>
  );
}

export function Section({ id, n, title, children }: { id: string; n: number; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="mt-12 scroll-mt-6">
      <div className="mb-3 flex items-baseline gap-3">
        <span className="font-mono text-[11px] text-ink-3">{String(n).padStart(2, "0")}</span>
        <h2 id={`${id}-h`} className="text-[16px] font-semibold leading-6">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export function Empty({ running, children }: { running: boolean; children: React.ReactNode }) {
  return <p className="py-2 text-[14px] text-ink-3">{running ? "Working on it…" : children}</p>;
}
