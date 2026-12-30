import type { ProjectView } from "@/lib/view";
import { stateName } from "@/lib/stage";
import { EngineTag, StageLine, StatusLabel } from "../primitives";
import { StageProblem } from "../StatusPanel";

const SECTION_TITLE: Record<number, string> = {
  1: "Project overview", 2: "Problem statement", 3: "Objectives and expected outcomes",
  4: "Target users", 5: "Functional requirements", 6: "Non-functional requirements",
};

/** Engines that run in each stage after Checkpoint 1, and whether they are built yet. */
const NEXT: Record<string, { engines: ("OR" | "CG" | "VR" | "QT")[]; text: string }> = {
  Research: { engines: ["OR", "CG"], text: "ORACLE researches existing work while COGNITO maps the knowledge you need." },
  Validate: { engines: ["VR", "QT"], text: "VERITAS validates assumptions and feasibility." },
};

/**
 * The Project Overview after Checkpoint 1 (UX spec 9, Stage 4): the Project DNA strip, the
 * stage line with Checkpoint 1 filled, what happens next, and the narratives GENESIS wrote.
 */
export function ProjectOverview({ view }: { view: ProjectView }) {
  const ctx = view.context?.payload ?? {};
  const w = view.workflow;
  const n = (t: string) => view.items.filter((i) => i.type === t).length;
  const next = NEXT[w.state];
  const stopped = w.status === "incomplete" || w.status === "paused_budget";
  // A stage whose engines are not built stops as "not built yet" (D28) or waits with queued jobs.
  const notBuilt = (w.status === "incomplete" && /not built yet/.test(w.reason ?? "")) || (w.state === "Research" && w.status === "running");

  return (
    <div className="mx-auto w-full max-w-[880px] px-6 pb-24 pt-10">
      {/* Project DNA */}
      <section aria-label="Project DNA" className="border-b border-line pb-8">
        <p className="label text-ink-3">Project DNA</p>
        <h1 className="mt-3 font-display text-[36px] font-medium leading-[42px] tracking-[-0.01em]">{String(ctx.name ?? view.title)}</h1>
        {ctx.one_line ? <p className="mt-2 max-w-[680px] text-[17px] leading-7 text-ink-2">{String(ctx.one_line)}</p> : null}
        <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4">
          {[
            ["Users", n("UserPersona")],
            ["Features", n("Feature")],
            ["Requirements", n("FunctionalRequirement") + n("NonFunctionalRequirement")],
            ["Assumptions", n("Assumption")],
          ].map(([k, v]) => (
            <div key={k as string}>
              <dt className="label text-ink-3">{k}</dt>
              <dd className="mt-1 font-mono text-[20px] text-ink tabular">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 flex flex-wrap gap-2">
          {((ctx.project_types as string[]) ?? []).map((t) => (
            <span key={t} className="rounded-[2px] border border-line-strong px-2 py-0.5 font-mono text-[12px] text-ink-2">
              {t.replace(/_/g, " ")}
            </span>
          ))}
        </p>
      </section>

      {/* Where the project is */}
      <section aria-label="Workflow" className="border-b border-line py-8">
        <StageLine done={w.checkpointsDone} waiting={w.status === "waiting"} />
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-[15px] text-ink">{stateName(w.state)}</span>
          {notBuilt ? (
            <StatusLabel tone="warning">Waiting · engines not built yet</StatusLabel>
          ) : (
            <StatusLabel tone={w.status === "waiting" ? "cyan" : stopped ? "error" : "muted"}>{w.status.replace("_", " ")}</StatusLabel>
          )}
          {next && (
            <span className="flex gap-3">
              {next.engines.map((e) => (
                <EngineTag key={e} code={e} />
              ))}
            </span>
          )}
        </div>
        {next && <p className="mt-3 max-w-[640px] text-[14px] leading-[22px] text-ink-2">{next.text}</p>}
        {notBuilt && (
          <p className="mt-2 max-w-[640px] text-[14px] leading-[22px] text-ink-3">
            This version of VISION has GENESIS only. The project waits here, with its jobs queued, until those engines are added. Nothing is simulated.
          </p>
        )}
        {stopped && !notBuilt && <StageProblem projectId={view.id} status={w.status} reason={w.reason} />}
        <p className="mt-4 font-mono text-[12px] text-ink-3 tabular">
          Model use so far: {view.cost.calls} calls · ${view.cost.usd.toFixed(4)}
        </p>
      </section>

      {/* Sections 1–6, as GENESIS wrote them */}
      <section aria-labelledby="narr-h" className="pt-8">
        <h2 id="narr-h" className="label text-ink-3">
          Blueprint · Part I, Understanding
        </h2>
        {view.narratives.length === 0 ? (
          <p className="mt-4 text-[14px] text-ink-3">{w.checkpointsDone === 0 ? "Written after you approve Checkpoint 1." : "GENESIS is writing sections 1 to 6."}</p>
        ) : (
          <div className="mt-2">
            {view.narratives.map((s) => (
              <article key={s.key} className="border-b border-line py-6">
                <h3 className="flex items-baseline gap-3 text-[18px] font-semibold leading-[26px]">
                  <span className="font-mono text-[12px] font-normal text-ink-3">§{s.section}</span>
                  {SECTION_TITLE[s.section] ?? `Section ${s.section}`}
                </h3>
                <p className="mt-3 max-w-[680px] whitespace-pre-line text-[16px] leading-[27px] text-ink-2">{s.text}</p>
              </article>
            ))}
            <p className="mt-4 text-[13px] text-ink-3">Proposed by GENESIS from your confirmed reconstruction. Tables for these sections come with the blueprint reader.</p>
          </div>
        )}
      </section>
    </div>
  );
}
