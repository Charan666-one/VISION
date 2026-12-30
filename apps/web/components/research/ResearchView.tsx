import type { EngineRun, ExcerptView, ProjectView, ResearchView as RV } from "@/lib/view";
import { EngineTag, ProvenanceMark, StatusLabel } from "../primitives";
import { StageProblem } from "../StatusPanel";

/**
 * The Research area (UX spec 8.3; Engine Contracts 4–5): what COGNITO says you need to know, and
 * what ORACLE actually found. Every finding shows the verbatim quotes it rests on, with a link to
 * the source; gaps in coverage are stated, never hidden. Nothing here is example data.
 */

const CATEGORY: Record<string, string> = { academic: "Academic", open_source: "Open source", commercial: "Commercial" };
const SOURCE_TYPE: Record<string, string> = {
  peer_reviewed: "Peer-reviewed", preprint: "Preprint", official_docs: "Official docs", open_source_repo: "Repository", package: "Package",
  model_card: "Model card", dataset_card: "Dataset card", vendor_page: "Vendor page", blog: "Blog", forum: "Forum", other: "Other",
};
const TEAM: Record<string, string> = { yes: "Team has it", partly: "Partly", no: "Gap", unknown: "Not known yet" };

export const RESEARCH_INDEX = [
  { anchor: "progress", label: "Research run" },
  { anchor: "concepts", label: "Concepts" },
  { anchor: "prerequisites", label: "Prerequisites" },
  { anchor: "coverage", label: "Coverage" },
  { anchor: "solutions", label: "Existing solutions" },
  { anchor: "approaches", label: "Approaches & limitations" },
  { anchor: "sources", label: "Sources" },
];

export function ResearchIndex() {
  return (
    <ol className="flex flex-col">
      {RESEARCH_INDEX.map((e, i) => (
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

export function ResearchView({ view }: { view: ProjectView }) {
  const r = view.research;
  const w = view.workflow;
  const running = w.state === "Research" && (w.status === "running" || w.status === "queued");
  const stopped = w.state === "Research" && (w.status === "incomplete" || w.status === "paused_budget");
  const narrative = (n: number) => view.narratives.find((x) => x.section === n);
  return (
    <div className="mx-auto w-full max-w-[960px] px-6 pb-24 pt-8">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <EngineTag code="CG" />
        <EngineTag code="OR" />
        {running ? <StatusLabel tone="cyan">Researching</StatusLabel> : stopped ? <StatusLabel tone="error">Stopped</StatusLabel> : r.runs.length ? <StatusLabel tone="success">Research complete</StatusLabel> : <StatusLabel tone="muted">Not started</StatusLabel>}
      </div>
      <h1 className="mt-4 font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em]">Research</h1>
      <p className="mt-3 max-w-[680px] text-[15px] leading-6 text-ink-2">
        What you need to understand to build this, and what already exists. Findings rest only on sources that were really retrieved; each shows the exact words it rests on.
      </p>

      <Section id="progress" n={1} title="Research run">
        <div className="grid gap-6 sm:grid-cols-2">
          {(["COGNITO", "ORACLE"] as const).map((e) => (
            <Run key={e} engine={e} run={r.runs.find((x) => x.engine === e)} />
          ))}
        </div>
        {stopped && <StageProblem projectId={view.id} status={w.status} reason={w.reason} />}
      </Section>

      <Section id="concepts" n={2} title="Concepts you need" engine="CG" note={narrative(7)?.text}>
        {r.concepts.length === 0 ? (
          <Empty running={running}>No concepts recorded yet.</Empty>
        ) : (
          <ul className="border-t border-line">
            {r.concepts.map((c) => (
              <li key={c.key} className="border-b border-line py-4">
                <details className="group">
                  <summary className="grid cursor-pointer list-none grid-cols-[16px_76px_1fr_auto] items-baseline gap-3 px-2 [&::-webkit-details-marker]:hidden">
                    <ProvenanceMark kind={c.mark} />
                    <span className="font-mono text-[12px] text-ink-3">{c.key}</span>
                    <span className="text-[15px] font-semibold text-ink">
                      {c.name}
                      <span className="mt-0.5 block text-[14px] font-normal leading-[22px] text-ink-2">{c.whyItMatters}</span>
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-ink-3">{c.difficulty}</span>
                  </summary>
                  <div className="ml-[107px] mt-3 max-w-[640px]">
                    <p className="whitespace-pre-line text-[15px] leading-[25px] text-ink">{c.explanation}</p>
                    {c.requiredBy.length > 0 && <p className="mt-2 font-mono text-[12px] text-ink-3">Needed by {c.requiredBy.join(", ")}</p>}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
        {r.glossary.length > 0 && (
          <details className="mt-6">
            <summary className="cursor-pointer text-[14px] text-ink-2 hover:text-ink">Glossary · {r.glossary.length} terms</summary>
            <dl className="mt-3 grid gap-x-8 gap-y-3 border-l border-line pl-5 sm:grid-cols-2">
              {r.glossary.map((g) => (
                <div key={g.key}>
                  <dt className="text-[14px] font-semibold text-ink">{g.term}</dt>
                  <dd className="text-[14px] leading-[22px] text-ink-2">{g.definition}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </Section>

      <Section id="prerequisites" n={3} title="Skills the build needs" engine="CG" note={narrative(8)?.text}>
        {r.prerequisites.length === 0 ? (
          <Empty running={running}>No prerequisites recorded yet.</Empty>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line-strong">
                {["Skill", "Level needed", "Team", "Learning effort"].map((h) => (
                  <th key={h} scope="col" className="label py-2 pr-4 font-medium text-ink-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.prerequisites.map((p) => (
                <tr key={p.key} className="border-b border-line align-baseline">
                  <td className="py-3 pr-4 text-[15px] text-ink">
                    <span className="mr-2 font-mono text-[12px] text-ink-3">{p.key}</span>
                    {p.skill}
                  </td>
                  <td className="py-3 pr-4 text-[14px] text-ink-2">{p.level}</td>
                  <td className={`py-3 pr-4 text-[14px] ${p.teamHasIt === "unknown" ? "text-warning" : p.teamHasIt === "no" ? "text-error" : "text-ink-2"}`}>{TEAM[p.teamHasIt] ?? p.teamHasIt}</td>
                  <td className="py-3 font-mono text-[13px] text-ink-2 tabular">
                    {p.effort ? `${p.effort.low}–${p.effort.high} ${p.effort.unit}` : "—"}
                    {p.effort && <span className="text-ink-3"> · likely {p.effort.likely}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {r.prerequisites.length > 0 && <p className="mt-3 text-[13px] text-ink-3">Learning effort is VISION&apos;s estimate. A skill is marked as the team&apos;s only when a team member lists it.</p>}
        {r.skillsQuestion && (
          <p className="mt-4 border-l-2 border-warning pl-4 text-[14px] leading-[22px] text-ink-2">
            <span className="font-mono text-[12px] text-ink-3">{r.skillsQuestion.key}</span> {r.skillsQuestion.question}{" "}
            <span className="text-ink-3">You answer this at Checkpoint 2, together with the feasibility findings.</span>
          </p>
        )}
      </Section>

      <Section id="coverage" n={4} title="What was searched" engine="OR">
        {r.coverage.length === 0 ? (
          <Empty running={running}>Coverage is recorded when the search finishes.</Empty>
        ) : (
          <ul className="border-t border-line">
            {r.coverage.map((c) => (
              <li key={c.key} className="grid gap-2 border-b border-line px-2 py-4 sm:grid-cols-[160px_1fr]">
                <div>
                  <p className="text-[15px] text-ink">{CATEGORY[c.category] ?? c.category}</p>
                  <StatusLabel tone={c.status === "complete" ? "success" : c.status === "partial" ? "warning" : "error"}>
                    {c.status === "failed" && c.resultCount === 0 && /Not searched/.test(c.note ?? "") ? "Not searched" : c.status}
                  </StatusLabel>
                </div>
                <div className="text-[14px] leading-[22px] text-ink-2">
                  <p>
                    <span className="font-mono text-ink tabular">{c.resultCount}</span> source{c.resultCount === 1 ? "" : "s"} kept
                    {c.noEvidence && " · nothing relevant was found"}
                  </p>
                  {c.queries.length > 0 && <p className="mt-1 font-mono text-[12px] text-ink-3">{c.queries.map((q) => `“${q}”`).join("  ")}</p>}
                  {c.note && <p className="mt-1 text-[13px] text-warning">{c.note}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {(r.dropped.length > 0 || r.searches.length > 0) && (
          <details className="mt-4">
            <summary className="cursor-pointer text-[14px] text-ink-2 hover:text-ink">Research log · {r.searches.length} searches · {r.dropped.length} results left out</summary>
            <ul className="mt-3 flex flex-col gap-1.5 border-l border-line pl-5 font-mono text-[12px] leading-5 text-ink-3">
              {r.searches.map((s, i) => (
                <li key={`s${i}`}>
                  <span className="text-ink-2">{s.adapter}</span> “{s.query}” · {s.outcome}
                  {s.note ? ` · ${s.note}` : ""}
                </li>
              ))}
              {r.dropped.map((d, i) => (
                <li key={`d${i}`}>
                  <span className="text-warning">{d.outcome.replace("dropped_", "left out: ")}</span> {d.url ? <a href={d.url} className="underline-offset-2 hover:underline" rel="noreferrer noopener" target="_blank">{d.url}</a> : null}
                  {d.note ? ` · ${d.note}` : ""}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Section>

      <Section id="solutions" n={5} title="Existing solutions" engine="OR" note={narrative(9)?.text}>
        {r.solutions.length === 0 ? (
          <Empty running={running}>{r.coverage.length ? "No existing solution was described by the retrieved sources." : "Not researched yet."}</Empty>
        ) : (
          <ul className="border-t border-line">
            {r.solutions.map((s) => (
              <li key={s.key} className="border-b border-line px-2 py-5">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-mono text-[12px] text-ink-3">{s.key}</span>
                  <span className="text-[16px] font-semibold text-ink">{s.name}</span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-ink-3">{CATEGORY[s.kind]}</span>
                  <span className={`ml-auto font-mono text-[11px] uppercase tracking-[0.04em] ${s.overlap === "high" ? "text-warning" : "text-ink-3"}`}>overlap: {s.overlap}</span>
                </div>
                <p className="mt-2 max-w-[720px] text-[15px] leading-[24px] text-ink-2">{s.description}</p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <List label="Strengths" items={s.strengths} />
                  <List label="Weaknesses for this project" items={s.weaknesses} />
                </div>
                <Quotes excerpts={s.excerpts} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="approaches" n={6} title="Approaches & limitations" engine="OR">
        {r.approaches.length === 0 && r.limitations.length === 0 ? (
          <Empty running={running}>{r.coverage.length ? "The retrieved sources did not describe distinct approaches." : "Not researched yet."}</Empty>
        ) : (
          <ul className="border-t border-line">
            {r.approaches.map((a) => (
              <li key={a.key} className="border-b border-line px-2 py-5">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-[12px] text-ink-3">{a.key}</span>
                  <span className="text-[16px] font-semibold text-ink">{a.name}</span>
                </div>
                <p className="mt-2 max-w-[720px] text-[15px] leading-[24px] text-ink-2">{a.description}</p>
                <p className="mt-1 text-[13px] text-ink-3">Typical use: {a.typicalUse}</p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <List label="Pros" items={a.pros} />
                  <List label="Cons" items={a.cons} />
                </div>
                {r.limitations.filter((l) => l.appliesTo === a.key).map((l) => (
                  <Limitation key={l.key} l={l} />
                ))}
                <Quotes excerpts={a.excerpts} />
              </li>
            ))}
            {r.limitations.filter((l) => !r.approaches.some((a) => a.key === l.appliesTo)).map((l) => (
              <li key={l.key} className="border-b border-line px-2 py-4">
                <Limitation l={l} withTarget />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="sources" n={7} title="Sources" engine="OR">
        {r.sources.length === 0 ? (
          <Empty running={running}>No sources kept yet.</Empty>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line-strong">
                {["Source", "Type", "Signals"].map((h) => (
                  <th key={h} scope="col" className="label py-2 pr-4 font-medium text-ink-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.sources.map((s) => (
                <tr key={s.key} className="border-b border-line align-baseline">
                  <td className="py-3 pr-4">
                    <span className="mr-2 font-mono text-[12px] text-ink-3">{s.key}</span>
                    <a href={s.url} target="_blank" rel="noreferrer noopener" className="text-[15px] text-ink underline-offset-4 hover:underline">
                      {s.title}
                    </a>
                    <span className="mt-0.5 block text-[13px] text-ink-3">{[s.authors.slice(0, 3).join(", ") + (s.authors.length > 3 ? " et al." : ""), s.venue, s.year].filter(Boolean).join(" · ")}</span>
                  </td>
                  <td className="py-3 pr-4 text-[14px] text-ink-2">
                    {SOURCE_TYPE[s.type] ?? s.type}
                    {s.tier && <span className="ml-2 font-mono text-[11px] text-ink-3" title="Credibility tier, from the source type: 1 is strongest">tier {s.tier}</span>}
                  </td>
                  <td className="py-3 font-mono text-[12px] text-ink-3 tabular">{signals(s.signals)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}

function signals(sig: Record<string, unknown>) {
  const parts: string[] = [];
  if (typeof sig.citations === "number") parts.push(`${sig.citations} citations`);
  if (typeof sig.stars === "number") parts.push(`${sig.stars} stars`);
  if (sig.last_activity) parts.push(`active ${sig.last_activity}`);
  if (sig.license) parts.push(String(sig.license));
  return parts.join(" · ") || "—";
}

function Section({ id, n, title, engine, note, children }: { id: string; n: number; title: string; engine?: "CG" | "OR"; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="mt-12 scroll-mt-6">
      <div className="mb-3 flex items-baseline gap-3">
        <span className="font-mono text-[11px] text-ink-3">{String(n).padStart(2, "0")}</span>
        <h2 id={`${id}-h`} className="text-[16px] font-semibold leading-6">
          {title}
        </h2>
        {engine && (
          <span className="ml-auto">
            <EngineTag code={engine} showName={false} />
          </span>
        )}
      </div>
      {note && <p className="mb-5 max-w-[720px] whitespace-pre-line text-[15px] leading-[25px] text-ink-2">{note}</p>}
      {children}
    </section>
  );
}

function Empty({ running, children }: { running: boolean; children: React.ReactNode }) {
  return <p className="py-2 text-[14px] text-ink-3">{running ? "Working on it…" : children}</p>;
}

function List({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="label text-ink-3">{label}</p>
      <ul className="mt-1 flex flex-col gap-1 text-[14px] leading-[22px] text-ink-2">
        {items.map((x) => (
          <li key={x}>· {x}</li>
        ))}
      </ul>
    </div>
  );
}

function Limitation({ l, withTarget = false }: { l: RV["limitations"][number]; withTarget?: boolean }) {
  return (
    <div className="mt-3 border-l-2 border-warning/60 pl-3">
      <p className="text-[14px] leading-[22px] text-ink">
        <span className="mr-2 font-mono text-[12px] text-ink-3">{l.key}</span>
        {l.statement}
        {withTarget && <span className="text-ink-3"> · applies to {l.appliesTo} {l.appliesToName}</span>}
      </p>
      <Quotes excerpts={l.excerpts} />
    </div>
  );
}

/** The verbatim evidence behind a finding, folded by default (progressive disclosure). */
function Quotes({ excerpts }: { excerpts: ExcerptView[] }) {
  if (!excerpts.length) return null;
  return (
    <details className="mt-3">
      <summary className="cursor-pointer font-mono text-[12px] text-ink-3 hover:text-ink">
        Evidence · {excerpts.length} quote{excerpts.length > 1 ? "s" : ""}
      </summary>
      <ul className="mt-2 flex flex-col gap-3">
        {excerpts.map((x) => (
          <li key={x.key}>
            <blockquote className="border-l border-violet/50 pl-3 text-[14px] leading-[22px] text-ink">“{x.quote}”</blockquote>
            <p className="mt-1 pl-3 font-mono text-[11px] text-ink-3">
              {x.key} · {x.url ? <a href={x.url} target="_blank" rel="noreferrer noopener" className="underline-offset-2 hover:underline">{x.sourceTitle}</a> : x.sourceTitle}
              {x.location ? ` · ${x.location}` : ""}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Run({ engine, run }: { engine: "COGNITO" | "ORACLE"; run: EngineRun | undefined }) {
  const total = engine === "ORACLE" ? 6 : 2;
  const done = run?.status === "succeeded";
  return (
    <div className="border-t border-line pt-3">
      <div className="flex items-center justify-between">
        <EngineTag code={engine === "ORACLE" ? "OR" : "CG"} />
        <StatusLabel tone={!run ? "muted" : done ? "success" : run.status === "failed" ? "error" : "cyan"}>
          {!run ? "waiting" : done ? "done" : run.status === "queued" ? "queued" : run.status}
        </StatusLabel>
      </div>
      <ol className="mt-3 flex flex-col gap-1.5" aria-live="polite">
        {(run?.steps ?? []).map((s, i) => (
          <li key={i} className="flex items-baseline gap-2 font-mono text-[12px] leading-5 text-ink-2">
            <span className="text-success" aria-hidden="true">✓</span>
            <span className="tabular text-ink-3">{s.done}/{s.total}</span>
            {s.label}
          </li>
        ))}
        {run && !done && run.status !== "failed" && (run.steps.length ?? 0) < total && (
          <li className="font-mono text-[12px] text-ink-3">
            <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-cyan" aria-hidden="true" />
            step {(run.steps.length ?? 0) + 1} of {total}…
          </li>
        )}
        {run?.status === "failed" && run.error && <li className="font-mono text-[12px] text-error">{run.error}</li>}
      </ol>
    </div>
  );
}
