import type { ProjectView, Range } from "@/lib/view";
import { EngineTag, StatusLabel } from "../primitives";
import { Empty, Runs, Section } from "../architecture/Architecture";

/**
 * Finalize (Workflow Spec 3): the implementation roadmap NEXUS planned (§26), the test strategy
 * VERITAS wrote (§27), the risk mitigations (§23) and what is still open (§28, assembled by CORE).
 * The deadline fit and the test coverage are computed, not written by a model; they are shown
 * first and plainly. VISION plans the work; it does not do it (D6).
 */

export const PLAN_INDEX = [
  { anchor: "roadmap", label: "Roadmap" },
  { anchor: "tests", label: "Test strategy" },
  { anchor: "risks", label: "Risks" },
  { anchor: "open", label: "Open questions" },
];

const LEVEL: Record<string, string> = {
  unit: "Unit", integration: "Integration", system: "System", acceptance: "Acceptance", performance: "Performance", security: "Security", usability: "Usability", ml_evaluation: "ML evaluation",
};
const LABEL: Record<string, string> = {
  finalize: "Writing the test strategy and risk sections",
  roadmap: "Planning the roadmap",
  refresh: "Checking the knowledge you need",
  refresh_overview: "Rewriting the project overview",
  audit: "Running every check and listing what is open",
};
const hours = (r: Range | null) => (r ? `${r.low}–${r.high} h` : "not estimated");

export function Plan({ view }: { view: ProjectView }) {
  const f = view.finalize;
  const w = view.workflow;
  const running = w.state === "Finalize" && (w.status === "running" || w.status === "queued");
  const nar = (n: number) => f.narratives.find((x) => x.section === n)?.text ?? null;
  // The computed first line is shown on its own; the prose after it below.
  const prose = (n: number) => nar(n)?.split("\n\n").slice(n === 26 || n === 27 ? 1 : 0).join("\n\n") ?? null;

  return (
    <div className="mx-auto w-full max-w-[960px] px-6 pb-24 pt-8">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <EngineTag code="NX" />
        <EngineTag code="VR" />
        <EngineTag code="VC" />
        {running ? <StatusLabel tone="cyan">Finalizing</StatusLabel> : w.state === "Render" ? <StatusLabel tone="cyan">Finalized · rendering the blueprint</StatusLabel> : w.state === "Ready" ? <StatusLabel tone="success">Finalized · blueprint ready</StatusLabel> : null}
      </div>
      <h1 className="mt-4 font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em]">Roadmap &amp; tests</h1>
      <p className="mt-3 max-w-[680px] text-[15px] leading-6 text-ink-2">
        The order to build your design in, how to know it works, and what is still open. This is the plan your team works from; VISION does not build it.
      </p>

      {(running || f.runs.some((r) => r.status === "failed")) && <Runs runs={f.runs.map((r) => ({ ...r, task: LABEL[r.task] ?? r.task }))} />}

      <Section id="roadmap" n={26} title="Implementation roadmap">
        {f.fit && (
          <p className={`max-w-[760px] border-l-2 pl-4 text-[15px] leading-6 text-ink ${f.overrun ? "border-warning" : f.fit.startsWith("Fits") ? "border-success" : "border-line-strong"}`}>
            <span className="label mr-2 text-ink-3">Deadline fit</span>
            {f.fit}
          </p>
        )}
        {f.milestones.length === 0 ? (
          <Empty running={running}>No roadmap yet.</Empty>
        ) : (
          <ol className="mt-6 flex flex-col">
            {f.milestones.map((m) => (
              <li key={m.key} className="grid grid-cols-[88px_1fr] gap-4 border-t border-line py-5">
                <div>
                  <p className="font-mono text-[12px] text-ink-3">{m.key}</p>
                  <p className="mt-1 font-mono text-[13px] text-ink tabular">{m.targetDate ?? "no date"}</p>
                </div>
                <div>
                  <h3 className="flex flex-wrap items-baseline gap-x-3 text-[16px] font-semibold leading-6">
                    {m.sequence}. {m.name}
                    {m.demonstrable && <span className="font-mono text-[11px] font-normal text-success">demonstrable</span>}
                  </h3>
                  <p className="mt-1 max-w-[680px] text-[14px] leading-[22px] text-ink-2">{m.goal}</p>
                  <table className="mt-4 w-full text-left text-[13px]">
                    <caption className="sr-only">Work packages of {m.name}</caption>
                    <thead>
                      <tr className="label text-ink-3">
                        <th scope="col" className="py-1.5 pr-4 font-normal">Work package</th>
                        <th scope="col" className="py-1.5 pr-4 font-normal">Builds</th>
                        <th scope="col" className="py-1.5 pr-4 font-normal">After</th>
                        <th scope="col" className="py-1.5 font-normal">Effort</th>
                      </tr>
                    </thead>
                    <tbody>
                      {m.packages.map((p) => (
                        <tr key={p.key} className="border-t border-line align-top">
                          <td className="py-2 pr-4">
                            <span className="font-mono text-[11px] text-ink-3">{p.key}</span> <span className="text-ink">{p.name}</span>
                            <p className="mt-0.5 text-ink-3">{p.description}</p>
                          </td>
                          <td className="py-2 pr-4 text-ink-2">{p.covers.map((c) => c.name).join(", ")}</td>
                          <td className="py-2 pr-4 font-mono text-[12px] text-ink-3">{p.after.length ? p.after.map((a) => a.key).join(", ") : "—"}</td>
                          <td className="whitespace-nowrap py-2 font-mono text-[12px] text-ink-2 tabular">{hours(p.effort)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </li>
            ))}
          </ol>
        )}
        {f.milestones.length > 0 && (
          <p className="mt-2 max-w-[760px] text-[13px] leading-5 text-ink-3">
            Dates come from QUANTUM&apos;s most likely estimates and your weekly hours; the effort of each work package is the sum of the components it builds. Learning time is spread across the plan.
          </p>
        )}
        {prose(26) && <p className="mt-6 max-w-[680px] whitespace-pre-line text-[15px] leading-[26px] text-ink-2">{prose(26)}</p>}
      </Section>

      <Section id="tests" n={27} title="Testing and evaluation strategy">
        {f.coverage && (
          <p className={`max-w-[760px] border-l-2 pl-4 text-[15px] leading-6 text-ink ${f.unverified.length ? "border-warning" : "border-success"}`}>
            <span className="label mr-2 text-ink-3">Coverage</span>
            {f.coverage}
          </p>
        )}
        {f.tests.length === 0 ? (
          <Empty running={running}>No test strategy yet.</Empty>
        ) : (
          <table className="mt-6 w-full text-left text-[13px]">
            <caption className="sr-only">Test strategy</caption>
            <thead>
              <tr className="label text-ink-3">
                <th scope="col" className="py-1.5 pr-4 font-normal">Level</th>
                <th scope="col" className="py-1.5 pr-4 font-normal">What is tested, and how</th>
                <th scope="col" className="py-1.5 pr-4 font-normal">Passes when</th>
                <th scope="col" className="py-1.5 font-normal">Verifies</th>
              </tr>
            </thead>
            <tbody>
              {f.tests.map((t) => (
                <tr key={t.key} className="border-t border-line align-top">
                  <td className="whitespace-nowrap py-2 pr-4 text-ink-2">{LEVEL[t.level] ?? t.level}</td>
                  <td className="py-2 pr-4">
                    <span className="text-ink">{t.description}</span>
                    <p className="mt-0.5 text-ink-3">{t.method}</p>
                  </td>
                  <td className="py-2 pr-4 text-ink-2">{t.exitCriterion}</td>
                  <td className="py-2 font-mono text-[12px] text-ink-3" title={t.verifies.map((v) => `${v.key} ${v.name}`).join("\n")}>
                    {t.verifies.map((v) => v.key).join(", ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {prose(27) && <p className="mt-6 max-w-[680px] whitespace-pre-line text-[15px] leading-[26px] text-ink-2">{prose(27)}</p>}
      </Section>

      <Section id="risks" n={23} title="Risk analysis">
        {f.risks.length === 0 ? (
          <Empty running={running}>No risks recorded.</Empty>
        ) : (
          <ul className="flex flex-col">
            {f.risks.map((r) => (
              <li key={r.key} className="grid grid-cols-[56px_1fr] gap-4 border-t border-line py-3 text-[14px]">
                <span className={`font-mono text-[13px] tabular ${r.score !== null && r.score >= 15 ? "text-warning" : "text-ink-2"}`}>{r.score ?? "—"}</span>
                <div>
                  <p className="text-ink">
                    <span className="mr-2 font-mono text-[11px] text-ink-3">{r.key}</span>
                    {r.statement}
                  </p>
                  <p className="mt-1 text-ink-3">{r.mitigation ? `Mitigation: ${r.mitigation}` : "No mitigation yet."}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[13px] text-ink-3">Scores are likelihood × impact (1–25), from QUANTUM.</p>
        {prose(23) && <p className="mt-6 max-w-[680px] whitespace-pre-line text-[15px] leading-[26px] text-ink-2">{prose(23)}</p>}
      </Section>

      <Section id="open" n={28} title="Open questions and unresolved decisions">
        {nar(28) ? (
          <div className="max-w-[760px] whitespace-pre-line text-[14px] leading-[23px] text-ink-2">{nar(28)}</div>
        ) : (
          <Empty running={running}>Assembled by VISION CORE once the other steps finish.</Empty>
        )}
      </Section>

      {(w.state === "Render" || w.state === "Ready") && (
        <p className="mt-12 max-w-[760px] border-t border-line pt-6 text-[14px] leading-[22px] text-ink-3">
          All 28 sections are written and every blocking check passes.{" "}
          {w.state === "Ready" ? (
            <a href={`/projects/${view.id}?view=blueprint`} className="text-cyan underline-offset-4 hover:underline">
              Read the finished blueprint →
            </a>
          ) : (
            "HOLO is assembling the blueprint from them."
          )}
        </p>
      )}
    </div>
  );
}
