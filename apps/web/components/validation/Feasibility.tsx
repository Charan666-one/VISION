"use client";

import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { decideCp2Action } from "@/app/actions";
import type { ActionResult, EngineRun, ExcerptView, ProjectView, ValidationView } from "@/lib/view";
import { EngineTag, FormError, StatusLabel, btnPrimary, btnSecondary } from "../primitives";

/**
 * Checkpoint 2 · Feasibility (Workflow Spec 5.1; UX spec 8.3 "verdict block"): the verdict first,
 * then what it rests on: time against effort, findings by dimension, risks by score,
 * differentiation, assumptions and the questions raised for this checkpoint. Summary first; the
 * evidence behind each finding is one click away. Nothing here is example data.
 */

const VERDICT: Record<string, { label: string; tone: "success" | "warning" | "error" }> = {
  proceed: { label: "Proceed", tone: "success" },
  proceed_with_changes: { label: "Proceed with changes", tone: "warning" },
  reconsider: { label: "Reconsider", tone: "error" },
};
const EFFECT: Record<string, { label: string; cls: string }> = {
  supports: { label: "supports", cls: "text-success" },
  concern: { label: "concern", cls: "text-warning" },
  blocker: { label: "blocker", cls: "text-error" },
};
const DIMENSION: Record<string, string> = { technical: "Technical", data: "Data", skill: "Skill", time: "Time", cost: "Cost", legal_ethical: "Legal & ethical" };
const DIM_ORDER = ["time", "technical", "skill", "data", "cost", "legal_ethical"];
const STATUS: Record<string, string> = { validated: "text-success", invalidated: "text-error", unverified: "text-ink-3" };
const DECISION: Record<string, string> = { proceed: "Proceeded to architecture", reshape: "Reshaped the idea", accept_changes: "Accepted the required changes", stop: "Stopped with a feasibility report" };

export const FEASIBILITY_INDEX = [
  { anchor: "verdict", label: "Verdict" },
  { anchor: "time", label: "Time & effort" },
  { anchor: "findings", label: "Findings" },
  { anchor: "risks", label: "Risks" },
  { anchor: "differentiation", label: "Differentiation" },
  { anchor: "assumptions", label: "Assumptions" },
  { anchor: "cp2-questions", label: "Open questions" },
];

export function FeasibilityIndex() {
  return (
    <ol className="flex flex-col">
      {FEASIBILITY_INDEX.map((e, i) => (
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

export function Feasibility({ view, waiting }: { view: ProjectView; waiting: boolean }) {
  const v = view.validation;
  const [dialog, setDialog] = useState<"proceed" | "reshape" | null>(null);
  const running = view.workflow.state === "Validate" && (view.workflow.status === "running" || view.workflow.status === "queued");
  const shown = [v.verdict?.key, ...v.findings.map((f) => f.key), ...v.risks.map((r) => r.key), ...v.differentiation.map((d) => d.key), v.effort?.key].filter((k): k is string => !!k);
  const blockers = v.findings.filter((f) => f.effect === "blocker").length;
  const concerns = v.findings.filter((f) => f.effect === "concern").length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[960px] px-6 pb-24 pt-8">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <EngineTag code="VR" />
            <EngineTag code="QT" />
            {waiting ? (
              <StatusLabel tone="cyan">Checkpoint 2 · waiting for you</StatusLabel>
            ) : v.decided ? (
              <StatusLabel tone="muted">Checkpoint 2 · decided</StatusLabel>
            ) : running ? (
              <StatusLabel tone="cyan">Validating</StatusLabel>
            ) : null}
          </div>
          <h1 className="mt-4 font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em]">Feasibility</h1>
          <p className="mt-3 max-w-[680px] text-[15px] leading-6 text-ink-2">
            Whether this project makes engineering sense for your team, time and skills, before any architecture is designed. VERITAS judges; QUANTUM puts numbers on effort and risk.
          </p>

          {running && <Runs runs={v.runs} />}

          {/* The verdict block */}
          <section id="verdict" aria-labelledby="verdict-h" className="mt-10 scroll-mt-6 border-y border-line-strong py-6">
            <h2 id="verdict-h" className="label text-ink-3">Verdict</h2>
            {v.verdict ? (
              <>
                <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <span className={`font-display text-[28px] font-medium leading-9 ${VERDICT[v.verdict.verdict]!.tone === "success" ? "text-success" : VERDICT[v.verdict.verdict]!.tone === "warning" ? "text-warning" : "text-error"}`}>
                    {VERDICT[v.verdict.verdict]!.label}
                  </span>
                  <span className="font-mono text-[12px] text-ink-3">{v.verdict.key} · {v.verdict.confidence} confidence</span>
                </div>
                <p className="mt-3 max-w-[720px] whitespace-pre-line text-[16px] leading-[27px] text-ink">{v.verdict.reasoning}</p>
                {v.verdict.requiredChanges.length > 0 && (
                  <div className="mt-5">
                    <p className="label text-ink-3">Required changes</p>
                    <ol className="mt-2 flex flex-col gap-2">
                      {v.verdict.requiredChanges.map((c, i) => (
                        <li key={i} className="grid grid-cols-[24px_1fr] text-[15px] leading-6 text-ink">
                          <span className="font-mono text-[12px] leading-6 text-ink-3">{i + 1}.</span>
                          {c}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                <p className="mt-4 font-mono text-[12px] text-ink-3">
                  {v.findings.length} findings · {blockers} blocker{blockers === 1 ? "" : "s"} · {concerns} concern{concerns === 1 ? "" : "s"} · {v.risks.length} risks
                  {v.verdict.basis ? ` · ${v.verdict.basis}` : ""}
                </p>
                {v.decided && (
                  <p className="mt-2 text-[13px] text-ink-2">
                    You decided: {DECISION[v.decided.decision] ?? v.decided.decision}
                    {v.decided.differs ? " (differs from VISION's recommendation; recorded in the decision log)" : ""}.
                  </p>
                )}
              </>
            ) : (
              <p className="mt-3 text-[14px] text-ink-3">{running ? "VERITAS gives the verdict after the findings and QUANTUM's estimate." : "No verdict yet."}</p>
            )}
          </section>

          <Section id="time" n={1} title="Time & effort" engine="QT">
            {v.effort ? (
              <div className="grid gap-6 sm:grid-cols-2">
                <Range label="Effort needed" r={v.effort} unit="h" note={`expected ${v.effort.expected} h · ${v.effort.confidence} confidence`} />
                {v.available ? <Range label="Available before the deadline" r={v.available} unit="h" note={`${v.available.weeks} weeks · your stated hours`} /> : <div><p className="label text-ink-3">Available before the deadline</p><p className="mt-2 text-[14px] text-ink-3">Unknown: no deadline or hours per week were given, so time feasibility cannot be computed.</p></div>}
                {v.effort.notes && <p className="text-[13px] leading-5 text-ink-3 sm:col-span-2">{v.effort.notes}</p>}
                {v.effort.assumptions.length > 0 && (
                  <div className="sm:col-span-2">
                    <p className="label text-ink-3">The range rests on</p>
                    <ul className="mt-1 flex flex-col gap-1 text-[14px] leading-[22px] text-ink-2">
                      {v.effort.assumptions.map((a) => (
                        <li key={a.key}><span className="mr-2 font-mono text-[12px] text-ink-3">{a.key}</span>{a.statement}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <Empty running={running}>No effort estimate yet.</Empty>
            )}
          </Section>

          <Section id="findings" n={2} title="Findings by dimension" engine="VR">
            {v.findings.length === 0 ? (
              <Empty running={running}>No findings yet.</Empty>
            ) : (
              <ul className="border-t border-line">
                {[...v.findings].sort((a, b) => DIM_ORDER.indexOf(a.dimension) - DIM_ORDER.indexOf(b.dimension)).map((f) => (
                  <li key={f.key} className="grid gap-2 border-b border-line px-2 py-4 sm:grid-cols-[150px_1fr]">
                    <div>
                      <p className="text-[15px] text-ink">{DIMENSION[f.dimension] ?? f.dimension}</p>
                      <p className={`font-mono text-[11px] uppercase tracking-[0.04em] ${EFFECT[f.effect]?.cls ?? "text-ink-3"}`}>{EFFECT[f.effect]?.label ?? f.effect}</p>
                    </div>
                    <div>
                      <p className="text-[15px] leading-6 text-ink-2">
                        <span className="mr-2 font-mono text-[12px] text-ink-3">{f.key}</span>
                        {f.finding}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-ink-3">{f.excerpts.length ? "evidence" : "VERITAS's judgement"} · {f.confidence} confidence</p>
                      <Quotes excerpts={f.excerpts} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section id="risks" n={3} title="Risks, highest score first" engine="VR">
            {v.risks.length === 0 ? (
              <Empty running={running}>No risks recorded yet.</Empty>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-line-strong">
                    {["Risk", "Likelihood × impact", "Mitigation"].map((h) => (
                      <th key={h} scope="col" className="label py-2 pr-4 font-medium text-ink-3">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {v.risks.map((r) => (
                    <tr key={r.key} className="border-b border-line align-baseline">
                      <td className="py-3 pr-4 text-[15px] leading-6 text-ink">
                        <span className="mr-2 font-mono text-[12px] text-ink-3">{r.key}</span>
                        {r.statement}
                        <span className="mt-0.5 block font-mono text-[11px] text-ink-3">{r.category.replace("_", " ")}{r.affects.length ? ` · affects ${r.affects.join(", ")}` : ""}</span>
                      </td>
                      <td className={`py-3 pr-4 font-mono text-[13px] tabular ${(r.score ?? 0) >= 15 ? "text-error" : (r.score ?? 0) >= 8 ? "text-warning" : "text-ink-2"}`}>
                        {r.score === null ? <span className="text-ink-3">unscored</span> : `${r.likelihood} × ${r.impact} = ${r.score}`}
                      </td>
                      <td className="py-3 text-[14px] leading-[22px] text-ink-2">
                        {r.mitigation ?? "—"}
                        {r.contingency && <span className="mt-1 block text-[13px] text-ink-3">If it happens: {r.contingency}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {v.risks.length > 0 && <p className="mt-3 text-[13px] text-ink-3">Likelihood and impact are QUANTUM&apos;s 1–5 judgements; the score is computed (likelihood × impact).</p>}
          </Section>

          <Section id="differentiation" n={4} title="Differentiation" engine="VR">
            {v.highOverlap.length > 0 && (
              <p className="mb-4 border-l-2 border-warning pl-4 text-[14px] leading-[22px] text-ink-2">
                High overlap with {v.highOverlap.map((x) => `${x.name} (${x.key})`).join(", ")}: it already does most of what this project plans.
              </p>
            )}
            {v.differentiation.length === 0 ? (
              <Empty running={running}>{v.findings.length ? "No difference from the existing solutions found was established." : "Not assessed yet."}</Empty>
            ) : (
              <ul className="border-t border-line">
                {v.differentiation.map((d) => (
                  <li key={d.key} className="border-b border-line px-2 py-4">
                    <p className="text-[15px] leading-6 text-ink">
                      <span className="mr-2 font-mono text-[12px] text-ink-3">{d.key}</span>
                      {d.statement}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-ink-3">{d.strength} · compared with {d.comparedTo.map((c) => `${c.name} (${c.key})`).join(", ")}</p>
                  </li>
                ))}
              </ul>
            )}
            {v.coverageGaps.length > 0 && (
              <p className="mt-4 text-[13px] text-warning">
                Research gaps: {v.coverageGaps.map((g) => `${g.category.replace("_", " ")} ${g.status === "failed" ? "missing" : "incomplete"}`).join(", ")}. Differentiation is judged only against what was found.
              </p>
            )}
          </Section>

          <Section id="assumptions" n={5} title="Assumptions, as validated" engine="VR">
            {v.assumptions.length === 0 ? (
              <Empty running={running}>No assumptions recorded.</Empty>
            ) : (
              <ul className="border-t border-line">
                {v.assumptions.map((a) => (
                  <li key={a.key} className="grid gap-1 border-b border-line px-2 py-3 sm:grid-cols-[1fr_120px]">
                    <div>
                      <p className="text-[15px] leading-6 text-ink">
                        <span className="mr-2 font-mono text-[12px] text-ink-3">{a.key}</span>
                        {a.statement}
                      </p>
                      {a.note && <p className="mt-0.5 text-[13px] leading-5 text-ink-3">{a.note}</p>}
                    </div>
                    <p className={`font-mono text-[11px] uppercase tracking-[0.04em] sm:text-right ${STATUS[a.status] ?? "text-ink-3"}`}>
                      {a.status}
                      <span className="block normal-case tracking-normal text-ink-3">impact if wrong: {a.impact}</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section id="cp2-questions" n={6} title="Open questions for this checkpoint">
            {v.questions.length === 0 ? (
              <Empty running={running}>No questions were raised for Checkpoint 2.</Empty>
            ) : (
              <ul className="border-t border-line">
                {v.questions.map((q) => (
                  <li key={q.key} className="border-b border-line px-2 py-3 text-[14px] leading-[22px] text-ink-2">
                    <span className="mr-2 font-mono text-[12px] text-ink-3">{q.key}</span>
                    {q.question}
                    <span className="mt-0.5 block font-mono text-[11px] text-ink-3">raised by {q.raisedBy.split(" ")[0]} · {q.state}</span>
                  </li>
                ))}
              </ul>
            )}
            {v.questions.length > 0 && <p className="mt-3 text-[13px] text-ink-3">They stay open and are listed in §28. Answering them here comes with a later version; you can reshape the idea to address them now.</p>}
          </Section>
        </div>
      </div>

      {waiting && v.verdict && (
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line-strong bg-elevated px-6 py-3" role="region" aria-label="Checkpoint 2 decision">
          <span className="h-2 w-2 rounded-full bg-cyan" aria-hidden="true" />
          <span className="text-[14px] text-ink">Checkpoint 2 · Feasibility</span>
          <span className="text-[13px] text-ink-3">VISION recommends: {v.recommendation === "proceed" ? "proceed" : v.recommendation === "reshape" ? "reshape the idea" : "accept the required changes"}</span>
          <span className="ml-auto flex flex-wrap gap-2">
            <button type="button" className={btnSecondary} disabled title="Writes a feasibility report and stops; comes with the blueprint renderer">
              Stop here
            </button>
            <button type="button" className={btnSecondary} disabled title="Applying the required changes automatically comes in the next version">
              Accept changes
            </button>
            <button type="button" className={v.recommendation === "reshape" ? btnPrimary : btnSecondary} onClick={() => setDialog("reshape")}>
              Reshape the idea
            </button>
            <button type="button" className={v.recommendation === "reshape" ? btnSecondary : btnPrimary} onClick={() => setDialog("proceed")}>
              Proceed to architecture
            </button>
          </span>
          {v.recommendation === "accept_changes" && (
            <p className="w-full text-[12px] text-ink-3">
              Accept changes and Stop are not available in this version. To apply the required changes now, reshape the idea; or proceed and keep them in mind.
            </p>
          )}
        </div>
      )}
      {dialog && <DecisionDialog kind={dialog} projectId={view.id} shown={shown} recommendation={v.recommendation} verdict={v.verdict?.verdict ?? null} onClose={() => setDialog(null)} />}
    </div>
  );
}

function Runs({ runs }: { runs: EngineRun[] }) {
  const LABEL: Record<string, string> = {
    check_claims: "Checking ORACLE's claims against their excerpts",
    link_resources: "Linking learning resources",
    validation_pass_1: "Validating assumptions, feasibility and differentiation",
    validate: "Estimating effort and scoring risks",
    verdict_and_narratives: "Giving the verdict and writing sections 10–12",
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

function Range({ label, r, unit, note }: { label: string; r: { low: number; likely: number; high: number }; unit: string; note: string }) {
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

function Section({ id, n, title, engine, children }: { id: string; n: number; title: string; engine?: "VR" | "QT"; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="mt-12 scroll-mt-6">
      <div className="mb-3 flex items-baseline gap-3">
        <span className="font-mono text-[11px] text-ink-3">{String(n).padStart(2, "0")}</span>
        <h2 id={`${id}-h`} className="text-[16px] font-semibold leading-6">{title}</h2>
        {engine && (
          <span className="ml-auto">
            <EngineTag code={engine} showName={false} />
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

function Empty({ running, children }: { running: boolean; children: React.ReactNode }) {
  return <p className="py-2 text-[14px] text-ink-3">{running ? "Working on it…" : children}</p>;
}

function Quotes({ excerpts }: { excerpts: ExcerptView[] }) {
  if (!excerpts.length) return null;
  return (
    <details className="mt-2">
      <summary className="cursor-pointer font-mono text-[12px] text-ink-3 hover:text-ink">Evidence · {excerpts.length} quote{excerpts.length > 1 ? "s" : ""}</summary>
      <ul className="mt-2 flex flex-col gap-3">
        {excerpts.map((x) => (
          <li key={x.key}>
            <blockquote className="border-l border-violet/50 pl-3 text-[14px] leading-[22px] text-ink">“{x.quote}”</blockquote>
            <p className="mt-1 pl-3 font-mono text-[11px] text-ink-3">
              {x.key} · {x.url ? <a href={x.url} target="_blank" rel="noreferrer noopener" className="underline-offset-2 hover:underline">{x.sourceTitle}</a> : x.sourceTitle}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

function DecisionDialog({ kind, projectId, shown, recommendation, verdict, onClose }: { kind: "proceed" | "reshape"; projectId: string; shown: string[]; recommendation: ValidationView["recommendation"]; verdict: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  useLayoutEffect(() => {
    ref.current?.showModal();
  }, []);
  const go = () =>
    start(async () => {
      const r: ActionResult = await decideCp2Action(projectId, kind, shown, recommendation);
      setError(r.ok ? null : r.error);
      if (r.ok) ref.current?.close();
    });
  const differs = recommendation !== null && recommendation !== kind;
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="cp2-title" className="m-auto w-[min(540px,calc(100vw-32px))] rounded-[10px] border border-line-strong bg-elevated p-0 text-ink shadow-[0_24px_64px_rgba(0,0,0,0.5)] backdrop:bg-canvas/70 backdrop:backdrop-blur-[4px]">
      <div className="p-6">
        <p className="label text-ink-3">Checkpoint 2</p>
        <h2 id="cp2-title" className="mt-2 text-[20px] font-semibold leading-7">
          {kind === "proceed" ? "Proceed to architecture?" : "Reshape the idea?"}
        </h2>
        <p className="mt-4 text-[14px] leading-[22px] text-ink-2">
          {kind === "proceed"
            ? "The validated project becomes the basis for the architecture. ATLAS designs it next, NEXUS maps how the parts depend on each other and QUANTUM scores the options; Checkpoint 3 then asks you to make the key decisions."
            : "You go back to the reconstruction: GENESIS reconstructs the idea again and you review it at Checkpoint 1. What you confirmed is kept; research and validation run again afterwards."}
        </p>
        {differs && (
          <p className="mt-3 border-l-2 border-warning pl-3 text-[14px] leading-[22px] text-ink-2">
            The verdict is “{verdict?.replace(/_/g, " ")}”. Choosing this differs from VISION&apos;s recommendation; that is your call, and it is recorded in the decision log.
          </p>
        )}
        <FormError message={error} />
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-6 py-4">
        <button type="button" className={btnSecondary} onClick={() => ref.current?.close()}>
          Keep reviewing
        </button>
        <button type="button" disabled={pending} className={btnPrimary} onClick={go}>
          {pending ? "Working…" : kind === "proceed" ? "Proceed to architecture" : "Reshape the idea"}
        </button>
      </div>
    </dialog>
  );
}
