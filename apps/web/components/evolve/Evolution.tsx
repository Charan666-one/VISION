"use client";

import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { decideCp4Action } from "@/app/actions";
import type { ActionResult, EnhancementView, ImpactView, ProjectView, ProposalState, Range } from "@/lib/view";
import { EngineTag, FormError, StatusLabel, btnPrimary, btnSecondary } from "../primitives";
import { Empty, Figure, Runs, Section } from "../architecture/Architecture";

/**
 * Checkpoint 4 · Improvements (Workflow Spec 3; Engine Contracts 10). EVOLVE's alternative
 * architecture and enhancements, each beside the impact CORE computed: what it affects, the effort
 * change, the score changes and the risks to re-check, with what could not be computed said
 * plainly. The user rejects, defers or keeps each open. Adopting needs Merge, which is not built,
 * so that choice is shown disabled with the reason. Nothing here is example data.
 */

export const EVOLVE_INDEX = [
  { anchor: "capacity", label: "Effort & time" },
  { anchor: "variant", label: "Alternative architecture" },
  { anchor: "enhancements", label: "Enhancements" },
];

const SCOPE: Record<EnhancementView["scope"], string> = { must_for_deadline: "For the deadline", stretch: "Stretch", future_work: "Future work" };
const STATE: Record<ProposalState, string> = { proposed: "Open", adopted: "Adopted", rejected: "Rejected", deferred: "Deferred" };
const CHANGE: Record<string, string> = { choose: "Choose", remove: "Leave out", change: "Change", add: "Add" };
const ADOPT_REASON = "Adopting applies the proposal to the design and re-runs the analysis (merge and refresh); that step is not built yet";

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const hours = (r: Range | null) => (r ? `${signed(r.low)} to ${signed(r.high)} h` : null);

export function Evolution({ view, waiting }: { view: ProjectView; waiting: boolean }) {
  const ev = view.evolution;
  const running = view.workflow.state === "Evolve" && (view.workflow.status === "running" || view.workflow.status === "queued");
  const proposals = [...(ev.variant ? [{ key: ev.variant.key, state: ev.variant.state }] : []), ...ev.enhancements.map((e) => ({ key: e.key, state: e.state }))];
  const [choices, setChoices] = useState<Record<string, ProposalState>>(() => Object.fromEntries(proposals.map((x) => [x.key, x.state])));
  const [dialog, setDialog] = useState(false);
  const failed = ev.runs.filter((r) => r.status === "failed");
  const editable = waiting;
  const set = (key: string, s: ProposalState) => setChoices((c) => ({ ...c, [key]: s }));
  const count = (s: ProposalState) => Object.values(choices).filter((x) => x === s).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[960px] px-6 pb-24 pt-8">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <EngineTag code="EV" />
            <EngineTag code="VC" />
            {waiting ? (
              <StatusLabel tone="cyan">Checkpoint 4 · waiting for you</StatusLabel>
            ) : ev.decided ? (
              <StatusLabel tone="muted">Checkpoint 4 · done</StatusLabel>
            ) : running ? (
              <StatusLabel tone="cyan">Exploring</StatusLabel>
            ) : null}
          </div>
          <h1 className="mt-4 font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em]">Improvements</h1>
          <p className="mt-3 max-w-[680px] text-[15px] leading-6 text-ink-2">
            Other ways to build the same project, and things worth adding. EVOLVE proposed them; VISION computed what each would change. Nothing here is applied to your design unless you adopt it.
          </p>

          {(running || failed.length > 0) && <Runs runs={ev.runs} />}
          {failed.length > 0 && !running && (
            <p className="mt-3 max-w-[760px] text-[14px] leading-[22px] text-ink-2">
              Part of this stage failed, so some proposals may be missing. You can still finish the checkpoint with what is here.
            </p>
          )}

          <section id="capacity" aria-labelledby="capacity-h" className="mt-10 scroll-mt-6 border-y border-line-strong py-6">
            <h2 id="capacity-h" className="label text-ink-3">Your design today</h2>
            {ev.effort ? (
              <div className="mt-4 grid gap-8 sm:grid-cols-3">
                <Figure label="Effort to build" r={ev.effort} unit="h" note={`expected ${ev.effort.pert} h`} />
                {ev.available && <Figure label="Your available time" r={ev.available} unit="h" note={`over ${ev.available.weeks} weeks`} />}
              </div>
            ) : (
              <Empty running={running}>No effort estimate yet.</Empty>
            )}
            <p className="mt-4 max-w-[760px] text-[13px] leading-5 text-ink-3">Each proposal below shows how it would move these numbers.</p>
          </section>

          <Section id="variant" n={1} title="Alternative architecture">
            {!ev.variant ? (
              <Empty running={running}>
                {failed.some((r) => r.task === "alternative_architecture") ? "EVOLVE could not propose an alternative this time." : "EVOLVE proposed no alternative: no decision had a second option to choose."}
              </Empty>
            ) : (
              <article aria-labelledby={`${ev.variant.key}-h`}>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-mono text-[12px] text-ink-3">{ev.variant.key}</span>
                  <h3 id={`${ev.variant.key}-h`} className="text-[17px] font-medium leading-6 text-ink">{ev.variant.name}</h3>
                </div>
                <p className="mt-2 max-w-[760px] text-[14px] leading-[22px] text-ink-2">{ev.variant.description}</p>

                <h4 className="label mt-6 text-ink-3">What it changes</h4>
                <table className="mt-2 w-full border-collapse text-left text-[14px]">
                  <tbody>
                    {ev.variant.changes.map((c, i) => (
                      <tr key={i} className="border-b border-line align-top">
                        <td className="w-[96px] py-2 pr-3 font-mono text-[12px] text-ink-3">{CHANGE[c.kind]}</td>
                        <td className="py-2 pr-3">
                          <span className="text-ink">{c.label}</span>
                          {c.context && <span className="mt-0.5 block font-mono text-[11px] text-ink-3">{c.context}</span>}
                          <span className="mt-0.5 block text-[13px] text-ink-2">{c.note}</span>
                        </td>
                        <td className="w-[210px] whitespace-nowrap py-2 text-right font-mono text-[12px] text-ink-3">{c.effort ? `${c.effort.low}–${c.effort.high} h, EVOLVE's estimate` : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {ev.variant.tradeoffs.length > 0 && (
                  <>
                    <h4 className="label mt-6 text-ink-3">Tradeoffs</h4>
                    <ul className="mt-2 flex max-w-[760px] list-disc flex-col gap-1 pl-5 text-[14px] leading-[22px] text-ink-2">
                      {ev.variant.tradeoffs.map((t, i) => <li key={i}>{t}</li>)}
                    </ul>
                  </>
                )}
                <Impact impact={ev.variant.impact} />
                <Choice k={ev.variant.key} state={choices[ev.variant.key] ?? ev.variant.state} editable={editable} onChange={set} />
              </article>
            )}
          </Section>

          <Section id="enhancements" n={2} title={`Enhancements (${ev.enhancements.length})`}>
            {ev.enhancements.length === 0 ? (
              <Empty running={running}>{failed.some((r) => r.task === "enhancements") ? "EVOLVE could not suggest enhancements this time." : "No enhancements yet."}</Empty>
            ) : (
              <div className="flex flex-col gap-10">
                {ev.enhancements.map((e) => (
                  <article key={e.key} aria-labelledby={`${e.key}-h`}>
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-mono text-[12px] text-ink-3">{e.key}</span>
                      <h3 id={`${e.key}-h`} className="text-[17px] font-medium leading-6 text-ink">{e.title}</h3>
                      <span className="font-mono text-[11px] text-ink-3">{SCOPE[e.scope]} · {e.category} · {e.effort.low}–{e.effort.high} h, EVOLVE&apos;s estimate</span>
                    </div>
                    <p className="mt-2 max-w-[760px] text-[14px] leading-[22px] text-ink-2">{e.description}</p>
                    {e.touches.length > 0 && (
                      <p className="mt-1 text-[13px] text-ink-3">
                        Changes {e.touches.map((t) => t.name).join(", ")}
                      </p>
                    )}
                    <Impact impact={e.impact} />
                    <Choice k={e.key} state={choices[e.key] ?? e.state} editable={editable} onChange={set} />
                  </article>
                ))}
              </div>
            )}
          </Section>

          {ev.narratives.length > 0 && (
            <Section id="sections" n={3} title="In the blueprint">
              {ev.narratives.map((n) => (
                <div key={n.section} className="mb-6 max-w-[760px]">
                  <p className="font-mono text-[11px] text-ink-3">§{n.section}</p>
                  <p className="mt-1 whitespace-pre-line text-[14px] leading-[22px] text-ink-2">{n.text}</p>
                </div>
              ))}
            </Section>
          )}
        </div>
      </div>

      {waiting && (
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line-strong bg-elevated px-6 py-3" role="region" aria-label="Checkpoint 4 decision">
          <span className="h-2 w-2 rounded-full bg-cyan" aria-hidden="true" />
          <span className="text-[14px] text-ink">Checkpoint 4 · Improvements</span>
          <span className="text-[13px] text-ink-3">
            {proposals.length === 0 ? "no proposals" : `${count("proposed")} open · ${count("deferred")} deferred · ${count("rejected")} rejected`}
          </span>
          <span className="ml-auto flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} onClick={() => setDialog(true)}>
              Finish Checkpoint 4
            </button>
          </span>
        </div>
      )}
      {dialog && <FinishDialog projectId={view.id} choices={choices} shown={proposals.map((x) => x.key)} onClose={() => setDialog(false)} />}
    </div>
  );
}

function Impact({ impact }: { impact: ImpactView | null }) {
  if (!impact) return <p className="mt-6 text-[14px] text-ink-3">No impact report: VISION has not computed what this would change.</p>;
  const effort = hours(impact.effortDelta);
  return (
    <div className="mt-6 border-l-2 border-line-strong pl-4">
      <p className="label text-ink-3">
        Impact <span className="ml-1 font-mono normal-case tracking-normal">{impact.key} · computed by VISION</span>
      </p>
      {impact.summary && <p className="mt-2 max-w-[740px] text-[14px] leading-[22px] text-ink">{impact.summary}</p>}
      <dl className="mt-3 grid max-w-[740px] grid-cols-[150px_1fr] gap-x-4 gap-y-2 text-[13px] leading-5">
        <dt className="text-ink-3">Effort</dt>
        <dd className="font-mono text-ink-2">{effort ? `${effort} (most likely ${signed(impact.effortDelta!.likely)} h)` : "not computed"}</dd>
        {impact.scores.map((s) => (
          <ScoreRow key={s.decision} s={s} />
        ))}
        <dt className="text-ink-3">Affects</dt>
        <dd className="text-ink-2">{impact.affected.length ? impact.affected.map((a) => a.name).join(", ") : "nothing recorded"}</dd>
        {impact.risks.length > 0 && (
          <>
            <dt className="text-ink-3">Risks to re-check</dt>
            <dd>
              <ul className="flex flex-col gap-1">
                {impact.risks.map((r, i) => (
                  <li key={r.key ?? i} className="text-ink-2">
                    {r.key && <span className="mr-1.5 font-mono text-[11px] text-ink-3">{r.key}</span>}
                    {r.statement && <span className="text-ink">{r.statement} </span>}
                    <span className="text-ink-3">{r.change}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </>
        )}
        <dt className="text-ink-3">How it was computed</dt>
        <dd className="text-ink-3">{impact.basis}</dd>
      </dl>
    </div>
  );
}

function ScoreRow({ s }: { s: ImpactView["scores"][number] }) {
  const lower = s.fromTotal !== null && s.toTotal !== null && s.toTotal < s.fromTotal;
  return (
    <>
      <dt className="text-ink-3" title={s.question}>{s.decision}</dt>
      <dd className="text-ink-2">
        {s.to.name} <span className="font-mono text-[12px] text-ink-3">{s.toTotal ?? "—"}</span> instead of {s.from?.name ?? "no choice"}{" "}
        <span className="font-mono text-[12px] text-ink-3">{s.fromTotal ?? "—"}</span>
        {lower && <span className="ml-2 text-[12px] text-warning">scores lower on your criteria</span>}
      </dd>
    </>
  );
}

function Choice({ k, state, editable, onChange }: { k: string; state: ProposalState; editable: boolean; onChange: (k: string, s: ProposalState) => void }) {
  if (!editable) return <p className="mt-4 font-mono text-[12px] text-ink-3">{STATE[state]}</p>;
  const opt = (s: ProposalState, label: string) => (
    <label className={`flex h-8 cursor-pointer items-center gap-2 rounded-[6px] border px-3 text-[13px] ${state === s ? "border-cyan text-ink" : "border-line-strong text-ink-2 hover:text-ink"}`}>
      <input type="radio" name={`choice-${k}`} className="accent-cyan" checked={state === s} onChange={() => onChange(k, s)} />
      {label}
    </label>
  );
  return (
    <fieldset className="mt-4 flex flex-wrap gap-2">
      <legend className="sr-only">Your choice for {k}</legend>
      <span className="flex h-8 cursor-not-allowed items-center gap-2 rounded-[6px] border border-line px-3 text-[13px] text-ink-3" title={ADOPT_REASON} aria-disabled="true">
        <input type="radio" disabled aria-label={`Adopt (not available: ${ADOPT_REASON})`} />
        Adopt
      </span>
      {opt("proposed", "Keep open")}
      {opt("deferred", "Defer")}
      {opt("rejected", "Reject")}
    </fieldset>
  );
}

function FinishDialog({ projectId, choices, shown, onClose }: { projectId: string; choices: Record<string, ProposalState>; shown: string[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  useLayoutEffect(() => {
    ref.current?.showModal();
  }, []);
  const go = () =>
    start(async () => {
      const r: ActionResult = await decideCp4Action(projectId, choices, shown);
      setError(r.ok ? null : r.error);
      if (r.ok) ref.current?.close();
    });
  const n = (s: ProposalState) => Object.values(choices).filter((x) => x === s).length;
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="cp4-title" className="m-auto w-[min(560px,calc(100vw-32px))] rounded-[10px] border border-line-strong bg-elevated p-0 text-ink shadow-[0_24px_64px_rgba(0,0,0,0.5)] backdrop:bg-canvas/70 backdrop:backdrop-blur-[4px]">
      <div className="p-6">
        <p className="label text-ink-3">Checkpoint 4</p>
        <h2 id="cp4-title" className="mt-2 text-[20px] font-semibold leading-7">Finish with your design as it is?</h2>
        <p className="mt-4 text-[14px] leading-[22px] text-ink-2">
          No proposal is adopted, so the design stays as you decided at Checkpoint 3. {n("rejected")} rejected, {n("deferred")} deferred and {n("proposed")} left open; all of them stay in the blueprint (§24–§25) with their impact.
        </p>
        <p className="mt-3 text-[14px] leading-[22px] text-ink-2">
          Next, VISION finalises the blueprint (roadmap, final checks, documents). That stage is not built yet, so the project will wait there with its jobs queued.
        </p>
        <FormError message={error} />
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-6 py-4">
        <button type="button" className={btnSecondary} onClick={() => ref.current?.close()}>
          Keep reviewing
        </button>
        <button type="button" disabled={pending} className={btnPrimary} onClick={go}>
          {pending ? "Working…" : "Finish Checkpoint 4"}
        </button>
      </div>
    </dialog>
  );
}
