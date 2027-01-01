import type { ProjectView } from "@/lib/view";
import { stateName } from "@/lib/stage";
import { EngineTag, StageLine, StatusLabel } from "../primitives";
import { StageProblem } from "../StatusPanel";

const SECTION_TITLE: Record<number, string> = {
  1: "Project overview", 2: "Problem statement", 3: "Objectives and expected outcomes",
  4: "Target users", 5: "Functional requirements", 6: "Non-functional requirements",
  7: "Technical domain explanation", 8: "Knowledge prerequisites", 9: "Existing solution research",
  10: "Differentiation analysis", 11: "Assumptions and constraints", 12: "Technical feasibility assessment",
  13: "System architecture", 14: "Component decomposition", 15: "Component responsibilities", 16: "Dependency graph",
  17: "Data-flow diagrams", 18: "Technology evaluation", 19: "Database design", 20: "API and interface specifications",
  21: "Infrastructure requirements", 22: "Resource and cost estimates",
  23: "Risk analysis", 24: "Alternative architectural approaches", 25: "Recommended features and enhancements",
  26: "Implementation roadmap", 27: "Testing and evaluation strategy", 28: "Open questions and unresolved decisions",
};
const PART: { label: string; sections: number[]; pending: string }[] = [
  { label: "Part I, Understanding", sections: [1, 2, 3, 4, 5, 6], pending: "GENESIS is writing sections 1 to 6." },
  { label: "Part II, Research & Validation", sections: [7, 8, 9, 10, 11, 12], pending: "COGNITO and ORACLE write sections 7 to 9 during Research; VERITAS writes 10 to 12 during Validate." },
  { label: "Part III, Architecture", sections: [13, 14, 15, 16, 17, 18, 19, 20, 21], pending: "ATLAS writes sections 13 to 15 and 18 to 21, and NEXUS 16 and 17, after Checkpoint 2." },
  { label: "Part IV, Analysis & Decisions", sections: [22, 23], pending: "QUANTUM writes section 22 after Checkpoint 2; VERITAS writes 23 after Checkpoint 4." },
  { label: "Part V, Evolution & Execution Plan", sections: [24, 25, 26, 27, 28], pending: "EVOLVE writes sections 24 and 25 after Checkpoint 3; NEXUS, VERITAS and VISION CORE write 26 to 28 after Checkpoint 4." },
];
const ENGINE_NAME: Record<string, string> = { VERITAS: "VERITAS", QUANTUM: "QUANTUM", NEXUS: "NEXUS", ATLAS: "ATLAS", HOLO: "HOLO", EVOLVE: "EVOLVE" };

/** Engines that run in each stage after Checkpoint 1, and whether they are built yet. */
const NEXT: Record<string, { engines: ("OR" | "CG" | "VR" | "QT" | "AT" | "NX" | "EV" | "GN" | "VC" | "HL")[]; text: string }> = {
  Research: { engines: ["OR", "CG"], text: "ORACLE researches existing work while COGNITO maps the knowledge you need." },
  Validate: { engines: ["VR", "QT"], text: "VERITAS validates assumptions, feasibility and differentiation; QUANTUM estimates the effort and scores the risks." },
  CP2: { engines: ["VR", "QT"], text: "Checkpoint 2 is waiting for you: read the verdict and decide whether to proceed." },
  Architect: { engines: ["AT"], text: "ATLAS designs the architecture: components, interfaces, data and technology decisions." },
  MapAndQuantify: { engines: ["NX", "QT"], text: "NEXUS maps dependencies and data flows; QUANTUM estimates effort and cost and scores the options of each decision." },
  CP3: { engines: ["AT", "QT"], text: "Checkpoint 3 is waiting for you: review the key decisions and confirm or change them." },
  Evolve: { engines: ["EV"], text: "EVOLVE proposes an alternative architecture and enhancements; VISION computes what each would change." },
  CP4: { engines: ["EV"], text: "Checkpoint 4 is waiting for you: review the proposals and their impact, then finish." },
  Finalize: { engines: ["NX", "VR", "CG", "GN", "VC"], text: "NEXUS plans the roadmap and VERITAS the tests; COGNITO checks the knowledge you need, GENESIS rewrites the overview, and VISION CORE runs every check and lists what is still open." },
  Render: { engines: ["HL"], text: "HOLO assembles the blueprint from the Project Model and runs the template checks." },
  Ready: { engines: ["HL"], text: "The blueprint is ready: read it, or download it as PDF, DOCX or Markdown." },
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
  const notBuilt = (w.status === "incomplete" && /not built yet/.test(w.reason ?? "")) || view.waitingFor.length > 0;
  const missing = view.waitingFor.map((t) => `${ENGINE_NAME[t.split(".")[0]!] ?? t.split(".")[0]}'s ${t.split(".")[1]!.replace(/_/g, " ")}`);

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
            The project waits here for {missing.length ? missing.join(", ") : "the missing steps"}, which this version of VISION does not run yet, with its jobs queued until they are added. Nothing is simulated.
          </p>
        )}
        {stopped && !notBuilt && <StageProblem projectId={view.id} status={w.status} reason={w.reason} />}
        {(view.validation.verdict || w.state === "Validate") && (
          <p className="mt-4">
            <a href={`/projects/${view.id}?view=feasibility`} className="text-[14px] text-cyan underline-offset-4 hover:underline">
              {w.state === "CP2" && w.status === "waiting" ? "Open Checkpoint 2 →" : w.state === "Validate" ? "See validation progress →" : "Read the feasibility verdict →"}
            </a>
          </p>
        )}
        {view.blueprint.render && (
          <p className="mt-2">
            <a href={`/projects/${view.id}?view=blueprint`} className="text-[14px] text-cyan underline-offset-4 hover:underline">
              Read the blueprint →
            </a>
            <a href={`/projects/${view.id}?view=exports`} className="ml-5 text-[14px] text-cyan underline-offset-4 hover:underline">
              Download it →
            </a>
          </p>
        )}
        {w.checkpointsDone >= 4 && (
          <p className="mt-2">
            <a href={`/projects/${view.id}?view=plan`} className="text-[14px] text-cyan underline-offset-4 hover:underline">
              {w.state === "Finalize" ? "See finalizing progress →" : "Read the roadmap and tests →"}
            </a>
          </p>
        )}
        {w.checkpointsDone >= 3 && (
          <p className="mt-2">
            <a href={`/projects/${view.id}?view=improvements`} className="text-[14px] text-cyan underline-offset-4 hover:underline">
              {w.state === "CP4" && w.status === "waiting" ? "Open Checkpoint 4 →" : w.state === "Evolve" ? "See EVOLVE's progress →" : "Read the improvements →"}
            </a>
          </p>
        )}
        {w.checkpointsDone >= 2 && (
          <p className="mt-2">
            <a href={`/projects/${view.id}?view=${w.state === "CP3" && w.status === "waiting" ? "decisions" : "architecture"}`} className="text-[14px] text-cyan underline-offset-4 hover:underline">
              {w.state === "CP3" && w.status === "waiting" ? "Open Checkpoint 3 →" : w.state === "Architect" || w.state === "MapAndQuantify" ? "See design progress →" : "Read the architecture →"}
            </a>
          </p>
        )}
        <p className="mt-4 font-mono text-[12px] text-ink-3 tabular">
          Model use so far: {view.cost.calls} calls · ${view.cost.usd.toFixed(4)}
        </p>
      </section>

      {/* The narratives written so far, by blueprint part */}
      {PART.map((part) => {
        const mine = view.narratives.filter((x) => part.sections.includes(x.section));
        if (part.sections[0] === 7 && mine.length === 0 && w.checkpointsDone === 0) return null;
        if ((part.sections[0] === 13 || part.sections[0] === 22) && mine.length === 0 && w.checkpointsDone < 2) return null;
        return (
          <section key={part.label} aria-label={`Blueprint ${part.label}`} className="pt-8">
            <h2 className="label text-ink-3">Blueprint · {part.label}</h2>
            {mine.length === 0 ? (
              <p className="mt-4 text-[14px] text-ink-3">{w.checkpointsDone === 0 ? "Written after you approve Checkpoint 1." : part.pending}</p>
            ) : (
              <div className="mt-2">
                {mine.map((s) => (
                  <article key={s.key} className="border-b border-line py-6">
                    <h3 className="flex items-baseline gap-3 text-[18px] font-semibold leading-[26px]">
                      <span className="font-mono text-[12px] font-normal text-ink-3">§{s.section}</span>
                      {SECTION_TITLE[s.section] ?? `Section ${s.section}`}
                    </h3>
                    <p className="mt-3 max-w-[680px] whitespace-pre-line text-[16px] leading-[27px] text-ink-2">{s.text}</p>
                  </article>
                ))}
                <p className="mt-4 text-[13px] text-ink-3">
                  {part.sections[0] === 1 ? "Proposed by GENESIS from your confirmed reconstruction." : part.sections[0] === 7 ? "Proposed by COGNITO, ORACLE and VERITAS. The evidence behind section 9 is under Research." : part.sections[0] === 13 ? "Proposed by ATLAS and NEXUS. The parts, decisions and scores are under Architecture." : part.sections[0] === 22 ? "Proposed by QUANTUM and VERITAS. The risk table is under Roadmap & tests." : "Proposed by EVOLVE, NEXUS and VERITAS; section 28 is assembled by VISION CORE. The roadmap and tests are under Roadmap & tests."} {view.blueprint.render ? "The tables for these sections are in the Blueprint." : "The tables for these sections come with the Blueprint, once it is rendered."}
                </p>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
