"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { addItemAction, answerQuestionAction, confirmItemAction, decideCp1Action, editItemAction, removeItemAction } from "@/app/actions";
import { ADDABLE, FIELDS, TYPE_LABEL, type FieldSpec } from "@/lib/fields";
import type { ActionResult, Item, Mark, ProjectView, Question } from "@/lib/view";
import { EngineTag, FormError, MARK_LABEL, ProvenanceMark, btnGhost, btnPrimary, btnSecondary, inputCls } from "../primitives";

const INDEX = [
  { n: 1, label: "Project identity", anchor: "identity" },
  { n: 2, label: "Questions for you", anchor: "questions" },
  { n: 3, label: "Problem", anchor: "problem" },
  { n: 4, label: "Objectives", anchor: "objectives" },
  { n: 5, label: "Target users", anchor: "users" },
  { n: 6, label: "How the system works", anchor: "ipo" },
  { n: 7, label: "Features & requirements", anchor: "features" },
  { n: 8, label: "Constraints", anchor: "constraints" },
  { n: 9, label: "Initial system sketch", anchor: "blocks" },
  { n: 10, label: "Assumptions & checks", anchor: "assumptions" },
];

/** The 10 elements, nested under "Understanding" in the left region (UX spec 9). */
export function PerceptionIndex() {
  return (
    <ol className="flex flex-col">
      {INDEX.map((e) => (
        <li key={e.n}>
          <a href={`#${e.anchor}`} className="grid h-7 grid-cols-[22px_1fr] items-center rounded-[6px] px-2 text-[13px] text-ink-2 hover:bg-elevated/60 hover:text-ink">
            <span className="font-mono text-[10.5px] text-ink-3">{String(e.n).padStart(2, "0")}</span>
            <span className="truncate">{e.label}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}

type Panel = { kind: "item"; key: string } | { kind: "add"; type: string; featureKey: string | null } | null;

export function Perception({ view, decided = false }: { view: ProjectView; decided?: boolean }) {
  const [panel, setPanel] = useState<Panel>(null);
  const [dialog, setDialog] = useState<"approve" | "revise" | null>(null);
  const byKey = useMemo(() => new Map([...view.items, ...(view.context ? [view.context] : [])].map((i) => [i.key, i])), [view]);
  const of = (t: string) => view.items.filter((i) => i.type === t);
  const select = (key: string) => setPanel({ kind: "item", key });
  const selected = panel?.kind === "item" ? panel.key : null;

  const features = of("Feature");
  const frs = of("FunctionalRequirement");
  const frsOf = (f: string) => frs.filter((r) => r.links.some((l) => l.dir === "out" && l.type === "part_of" && l.key === f));
  const unassigned = frs.filter((r) => !r.links.some((l) => l.dir === "out" && l.type === "part_of"));

  const counts = useMemo(() => {
    const c: Record<Mark, number> = { user: 0, inferred: 0, confirmed: 0, uncertain: 0 };
    view.items.forEach((i) => c[i.mark]++);
    return c;
  }, [view.items]);
  const openQuestions = view.questions.filter((q) => q.state === "open");
  const ctx = view.context;

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[960px] px-6 pb-16 pt-8">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <EngineTag code="GN" />
              {decided ? (
                <span className="font-mono text-[12px] tracking-[0.04em] text-success">CHECKPOINT 1 · APPROVED</span>
              ) : (
                <span className="font-mono text-[12px] tracking-[0.04em] text-cyan">WAITING FOR YOU · CHECKPOINT 1</span>
              )}
            </div>

            {/* 1 Identity and classification */}
            <section id="identity" className="mt-6 scroll-mt-6" aria-label="Project identity and classification">
              <button type="button" onClick={() => ctx && select(ctx.key)} className="group block text-left">
                <span className="flex items-start gap-3">
                  <span className="font-display text-[36px] font-medium leading-[42px] tracking-[-0.01em] group-hover:text-cyan">{String(ctx?.payload.name ?? "Unnamed project")}</span>
                </span>
                <span className="mt-2 block max-w-[640px] text-[17px] leading-7 text-ink-2">{String(ctx?.payload.one_line ?? "")}</span>
              </button>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {((ctx?.payload.project_types as string[]) ?? []).map((c) => (
                  <span key={c} className="rounded-[2px] border border-line-strong px-2 py-0.5 font-mono text-[12px] text-ink-2">
                    {c.replace(/_/g, " ")}
                  </span>
                ))}
                {ctx && <span className="ml-1 text-[13px] text-ink-3">{contextLine(ctx.payload)}</span>}
              </div>
            </section>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-line py-3" aria-label="Provenance summary">
              {(["user", "inferred", "confirmed", "uncertain"] as Mark[]).map((p) => (
                <span key={p} className="flex items-center gap-2 text-[13px] text-ink-2">
                  <ProvenanceMark kind={p} />
                  {MARK_LABEL[p]}
                  <span className="font-mono text-ink tabular">{counts[p]}</span>
                </span>
              ))}
              <span className="ml-auto font-mono text-[12px] text-ink-3 tabular">
                Questions answered {view.questions.length - openQuestions.length} / {view.questions.length}
              </span>
            </div>

            {/* 2 Questions (D14: one round, at most 7) */}
            <Group id="questions" n={2} title="Questions for you" note={view.questions.length ? "Answer what you know. For the rest, let VISION assume: it records the assumption openly." : undefined}>
              {view.questions.length === 0 ? (
                <p className="text-[14px] text-ink-3">GENESIS has no questions for this idea.</p>
              ) : (
                <ol className="border-t border-line">
                  {view.questions.map((q) => (
                    <QuestionRow key={q.key} projectId={view.id} q={q} byKey={byKey} onSelect={select} />
                  ))}
                </ol>
              )}
            </Group>

            {/* 3 Problem */}
            <Group id="problem" n={3} title="Problem">
              {of("Problem").map((i) => (
                <button key={i.key} type="button" onClick={() => select(i.key)} aria-pressed={selected === i.key} className={`block w-full rounded-[6px] p-3 text-left transition-colors duration-[80ms] ${selected === i.key ? "bg-elevated" : "hover:bg-raised"}`}>
                  <span className="flex items-center gap-2">
                    <ProvenanceMark kind={i.mark} />
                    <KeyChip k={i.key} active={selected === i.key} />
                  </span>
                  <span className="mt-2 block max-w-[720px] text-[16px] leading-[26px] text-ink">{i.detail}</span>
                  <span className="mt-1.5 block text-[14px] text-ink-3">{i.meta.join(" · ")}</span>
                </button>
              ))}
            </Group>

            {/* 4 Objectives */}
            <Group id="objectives" n={4} title="Objectives" onAdd={() => setPanel({ kind: "add", type: "Objective", featureKey: null })} addLabel="Add objective">
              <Rows items={of("Objective")} selected={selected} onSelect={select} />
            </Group>

            {/* 5 Users */}
            <Group id="users" n={5} title="Target users" onAdd={() => setPanel({ kind: "add", type: "UserPersona", featureKey: null })} addLabel="Add user">
              <Rows items={of("UserPersona")} selected={selected} onSelect={select} />
            </Group>

            {/* 6 Input → processing → output (the centrepiece) */}
            <IPOBand inputs={of("SystemInput")} steps={of("ProcessingStep")} outputs={of("SystemOutput")} selected={selected} onSelect={select} onAdd={(type) => setPanel({ kind: "add", type, featureKey: null })} />

            {/* 7 Features and requirements */}
            <Group id="features" n={7} title="Features & requirements" onAdd={() => setPanel({ kind: "add", type: "Feature", featureKey: null })} addLabel="Add feature" note="Checkpoint 1 reviews the must and should requirements. Could and won't items are listed but confirmed later.">
              <div className="flex flex-col gap-6">
                {features.map((f) => (
                  <div key={f.key}>
                    <Rows items={[f]} selected={selected} onSelect={select} strong />
                    <div className="ml-6 border-l border-line pl-3">
                      <Rows items={frsOf(f.key)} selected={selected} onSelect={select} compact />
                      <button type="button" className={`${btnGhost} mt-1`} onClick={() => setPanel({ kind: "add", type: "FunctionalRequirement", featureKey: f.key })}>
                        + Add requirement
                      </button>
                    </div>
                  </div>
                ))}
                {unassigned.length > 0 && (
                  <div>
                    <p className="label mb-2 text-warning">Requirements without a feature</p>
                    <Rows items={unassigned} selected={selected} onSelect={select} compact />
                  </div>
                )}
              </div>
            </Group>

            {/* 8 Constraints */}
            <Group id="constraints" n={8} title="Constraints" onAdd={() => setPanel({ kind: "add", type: "Constraint", featureKey: null })} addLabel="Add constraint">
              <Rows items={of("Constraint")} selected={selected} onSelect={select} />
            </Group>

            {/* 9 Initial system sketch */}
            <Group id="blocks" n={9} title="Initial system sketch" note="A sketch, not the architecture. ATLAS designs the real components after research and validation.">
              <div className="flex flex-wrap gap-3">
                {of("ConceptualBlock").map((b) => (
                  <button key={b.key} type="button" onClick={() => select(b.key)} aria-pressed={selected === b.key} className={`flex items-center gap-2 rounded-[2px] border px-3 py-2 text-[14px] transition-colors duration-[80ms] ${selected === b.key ? "border-cyan/60 bg-elevated text-ink" : "border-line-strong bg-raised text-ink hover:border-ink-3"}`}>
                    <ProvenanceMark kind={b.mark} />
                    <span className="font-mono text-[11px] text-ink-3">{b.key}</span>
                    {b.title}
                    {(b.payload.connects_to as string[])?.length > 0 && <span className="font-mono text-[11px] text-ink-3">→ {(b.payload.connects_to as string[]).join(", ")}</span>}
                  </button>
                ))}
              </div>
            </Group>

            {/* 10 Assumptions and checks */}
            <Group id="assumptions" n={10} title="Assumptions & checks">
              <Rows items={of("Assumption")} selected={selected} onSelect={select} />
              {view.checks.length > 0 && (
                <div className="mt-6">
                  <p className="label text-warning">Checks to review</p>
                  <ul className="mt-2 border-t border-line">
                    {view.checks.map((c) => (
                      <li key={c.key} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-2 py-2.5 text-[14px] text-ink-2">
                        <span className="font-mono text-[12px] text-ink-3">{c.key}</span>
                        {c.message}
                        {c.about.map((k) => (
                          <KeyChip key={k} k={k} onClick={() => select(k)} />
                        ))}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[13px] text-ink-3">These do not block approval. Fix them by editing the items, or they are listed among the open questions in §28.</p>
                </div>
              )}
              {of("NonFunctionalRequirement").length + of("Outcome").length > 0 && (
                <p className="mt-6 text-[13px] text-ink-3">
                  {of("NonFunctionalRequirement").length} quality requirements and {of("Outcome").length} outcomes were also written. They are not part of this checkpoint: their targets are estimated later, and they appear in the blueprint.
                </p>
              )}
            </Group>
          </div>
        </div>

        {/* Decision bar (UX spec 8.1): Checkpoint 1 */}
        {!decided && <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line-strong bg-elevated px-6 py-3" role="region" aria-label="Checkpoint 1 decision">
          <span className="h-2 w-2 rounded-full bg-cyan" aria-hidden="true" />
          <span className="text-[14px] text-ink">Checkpoint 1 · Idea baseline</span>
          <span className="text-[13px] text-ink-3">
            {openQuestions.length ? `${openQuestions.length} unanswered question${openQuestions.length > 1 ? "s" : ""} · ` : ""}
            {counts.inferred + counts.uncertain} items inferred or uncertain
          </span>
          <span className="ml-auto flex gap-2">
            <button type="button" className={btnSecondary} onClick={() => setDialog("revise")}>
              Revise
            </button>
            <button type="button" className={btnPrimary} onClick={() => setDialog("approve")}>
              Approve reconstruction
            </button>
          </span>
        </div>}
      </div>

      {/* Inspector (contextual; an overlay on small screens) */}
      <aside aria-label="Inspector" className={`${panel ? "fixed inset-x-0 bottom-0 z-30 max-h-[75vh] border-t" : "hidden"} overflow-y-auto border-line bg-raised lg:static lg:z-auto lg:block lg:max-h-none lg:w-[380px] lg:shrink-0 lg:border-l lg:border-t-0`}>
        {panel?.kind === "item" && byKey.get(panel.key) ? (
          <Inspector key={`${panel.key}:${byKey.get(panel.key)!.version}`} projectId={view.id} item={byKey.get(panel.key)!} byKey={byKey} onSelect={select} onClose={() => setPanel(null)} questions={view.questions} />
        ) : panel?.kind === "add" ? (
          <AddForm key={`${panel.type}:${panel.featureKey}`} projectId={view.id} type={panel.type} featureKey={panel.featureKey} features={features} onDone={() => setPanel(null)} />
        ) : (
          <div className="p-6">
            <p className="label text-ink-3">Inspector</p>
            <p className="mt-3 text-[14px] leading-[22px] text-ink-2">Select any element to see where it came from, then confirm, edit or remove it.</p>
            <ul className="mt-6 flex flex-col gap-2.5">
              {(["user", "inferred", "confirmed", "uncertain"] as Mark[]).map((m) => (
                <li key={m}>
                  <ProvenanceMark kind={m} withLabel />
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>

      {dialog && (
        <DecisionDialog
          kind={dialog}
          projectId={view.id}
          shown={[...view.items.map((i) => i.key), ...(ctx ? [ctx.key] : []), ...view.questions.map((q) => q.key)]}
          counts={counts}
          openQuestions={openQuestions.length}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function contextLine(p: Record<string, unknown>) {
  const h = p.hours_per_week as { low: number; high: number } | null;
  return [
    String(p.purpose ?? ""),
    p.deadline ? `deadline ${p.deadline}` : "no deadline given",
    `team of ${p.team_size}`,
    String(p.skill_level ?? ""),
    h ? `${h.low}–${h.high} h/week` : "",
  ].filter(Boolean).join(" · ");
}

/* ------------------------------------------------------------------ */

function KeyChip({ k, active = false, onClick }: { k: string; active?: boolean; onClick?: () => void }) {
  const cls = `inline-flex h-5 items-center rounded-[2px] border px-1.5 font-mono text-[12px] leading-none tabular transition-colors duration-[80ms] ${active ? "border-cyan/60 text-cyan" : "border-line-strong text-ink-2 hover:border-cyan/50 hover:text-ink"}`;
  if (!onClick) return <span className={cls}>{k}</span>;
  return (
    <button type="button" onClick={onClick} className={cls} aria-label={`Inspect ${k}`}>
      {k}
    </button>
  );
}

function Group({ id, n, title, children, onAdd, addLabel, note }: { id: string; n: number; title: string; children: React.ReactNode; onAdd?: () => void; addLabel?: string; note?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="mt-12 scroll-mt-6">
      <div className="mb-3 flex items-baseline gap-3">
        <span className="font-mono text-[11px] text-ink-3">{String(n).padStart(2, "0")}</span>
        <h2 id={`${id}-h`} className="text-[16px] font-semibold leading-6">
          {title}
        </h2>
        {onAdd && (
          <button type="button" onClick={onAdd} className={`${btnGhost} ml-auto`}>
            + {addLabel}
          </button>
        )}
      </div>
      {note && <p className="-mt-1 mb-3 text-[13px] leading-5 text-ink-3">{note}</p>}
      {children}
    </section>
  );
}

function Rows({ items, selected, onSelect, compact = false, strong = false }: { items: Item[]; selected: string | null; onSelect: (k: string) => void; compact?: boolean; strong?: boolean }) {
  if (!items.length) return <p className="py-2 text-[13px] text-ink-3">None yet.</p>;
  return (
    <ul className={compact ? "" : "border-t border-line"}>
      {items.map((i) => (
        <li key={i.key} className={compact ? "" : "border-b border-line"}>
          <button
            type="button"
            onClick={() => onSelect(i.key)}
            aria-pressed={selected === i.key}
            className={`grid w-full grid-cols-[16px_76px_1fr] items-baseline gap-3 px-2 ${compact ? "py-2" : "py-3"} text-left transition-colors duration-[80ms] sm:grid-cols-[16px_84px_1fr_auto] ${selected === i.key ? "bg-elevated" : "hover:bg-raised"}`}
          >
            <ProvenanceMark kind={i.mark} />
            <span className={`font-mono text-[12px] ${selected === i.key ? "text-cyan" : "text-ink-3"}`}>{i.key}</span>
            <span className={`${compact ? "text-[14px]" : "text-[15px]"} ${strong ? "font-semibold" : ""} leading-[22px] text-ink`}>
              {i.title}
              {i.detail && !compact && <span className="mt-0.5 block text-[14px] font-normal leading-[22px] text-ink-2">{i.detail}</span>}
            </span>
            <span className="col-span-3 font-mono text-[11px] uppercase tracking-[0.04em] text-ink-3 sm:col-span-1">{i.meta.join(" · ")}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* Questions: answer, let VISION assume, or skip (Workflow Spec 3.1)    */
/* ------------------------------------------------------------------ */

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<ActionResult>, onOk?: () => void) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : r.error);
      if (r.ok) onOk?.();
    });
  return { pending, error, run };
}

function QuestionRow({ projectId, q, byKey, onSelect }: { projectId: string; q: Question; byKey: Map<string, Item>; onSelect: (k: string) => void }) {
  const [text, setText] = useState("");
  const { pending, error, run } = useAction();
  const answered = q.state !== "open";
  const sev = { affects_verdict: "Affects feasibility", affects_section: "Affects a section", informational: "Good to know" }[q.severity] ?? q.severity;
  return (
    <li className="border-b border-line px-2 py-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-mono text-[12px] text-ink-3">{q.key}</span>
        <span className={`font-mono text-[11px] uppercase tracking-[0.04em] ${q.severity === "affects_verdict" ? "text-warning" : "text-ink-3"}`}>{sev}</span>
        {q.about.filter((k) => byKey.has(k)).map((k) => (
          <KeyChip key={k} k={k} onClick={() => onSelect(k)} />
        ))}
      </div>
      <p className="mt-2 max-w-[720px] text-[15px] leading-6 text-ink">{q.question}</p>
      {answered ? (
        <p className="mt-2 flex items-center gap-2 text-[14px] text-ink-2">
          <ProvenanceMark kind="confirmed" />
          {q.state === "deferred" ? "Skipped for now." : q.resolution === "Let VISION assume." ? `VISION will assume: ${q.ifAssumed ?? "a reasonable default"}` : `Your answer: ${q.resolution}`}
        </p>
      ) : (
        <div className="mt-3">
          <label htmlFor={`a-${q.key}`} className="sr-only">
            Your answer to {q.key}
          </label>
          <textarea id={`a-${q.key}`} value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={600} placeholder="Your answer" className={`${inputCls} mt-0 resize-y py-2 leading-[22px]`} />
          {q.ifAssumed && <p className="mt-2 text-[13px] leading-5 text-ink-3">If you let VISION assume: {q.ifAssumed}</p>}
          <FormError message={error} />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={pending || !text.trim()} className={btnSecondary} onClick={() => run(() => answerQuestionAction(projectId, q.key, { text }))}>
              Answer
            </button>
            <button type="button" disabled={pending} className={btnGhost} onClick={() => run(() => answerQuestionAction(projectId, q.key, { assume: true }))}>
              Let VISION assume
            </button>
            <button type="button" disabled={pending} className={btnGhost} onClick={() => run(() => answerQuestionAction(projectId, q.key, { skip: true }))}>
              Skip
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Input → processing → output band; every line is a real consumes/produces reference */
/* ------------------------------------------------------------------ */

function IPOBand({ inputs, steps, outputs, selected, onSelect, onAdd }: { inputs: Item[]; steps: Item[]; outputs: Item[]; selected: string | null; onSelect: (k: string) => void; onAdd: (type: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<{ id: string; d: string; from: string; to: string }[]>([]);
  const flows = useMemo(
    () =>
      steps.flatMap((s) => [
        ...((s.payload.consumes as string[]) ?? []).map((k) => ({ from: k, to: s.key })),
        ...((s.payload.produces as string[]) ?? []).map((k) => ({ from: s.key, to: k })),
      ]),
    [steps],
  );

  const measure = useCallback(() => {
    const root = ref.current;
    if (!root) return;
    const box = root.getBoundingClientRect();
    const rect = (k: string) => root.querySelector<HTMLElement>(`[data-node="${k}"]`)?.getBoundingClientRect();
    const out: { id: string; d: string; from: string; to: string }[] = [];
    for (const f of flows) {
      const a = rect(f.from);
      const b = rect(f.to);
      if (!a || !b) continue;
      // An output feeding a later step runs right to left.
      const [l, r] = a.left <= b.left ? [a, b] : [b, a];
      const x1 = l.right - box.left;
      const y1 = l.top + l.height / 2 - box.top;
      const x2 = r.left - box.left;
      const y2 = r.top + r.height / 2 - box.top;
      const dx = (x2 - x1) / 2;
      out.push({ id: `${f.from}>${f.to}`, from: f.from, to: f.to, d: `M${x1} ${y1} C${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}` });
    }
    setPaths(out);
  }, [flows]);

  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [measure]);

  const cols: { items: Item[]; label: string; type: string | null }[] = [
    { items: inputs, label: "Inputs", type: "SystemInput" },
    { items: steps, label: "Processing", type: null },
    { items: outputs, label: "Outputs", type: "SystemOutput" },
  ];
  return (
    <section id="ipo" aria-labelledby="ipo-h" className="mt-12 scroll-mt-6">
      <div className="mb-3 flex flex-wrap items-baseline gap-3">
        <span className="font-mono text-[11px] text-ink-3">06</span>
        <h2 id="ipo-h" className="text-[16px] font-semibold leading-6">
          How the system works
        </h2>
        <span className="text-[13px] text-ink-3">Each line is a step really consuming an input or producing an output.</span>
      </div>
      <div ref={ref} className="relative grid grid-cols-1 gap-8 rounded-[10px] border border-line p-5 md:grid-cols-3 md:gap-14">
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 hidden h-full w-full overflow-visible md:block">
          {paths.map((p) => {
            const on = selected === p.from || selected === p.to;
            return <path key={p.id} d={p.d} fill="none" stroke={on ? "var(--color-cyan)" : "var(--color-ink-3)"} strokeOpacity={on ? 1 : 0.5} strokeWidth={1} style={{ transition: "stroke 140ms cubic-bezier(0.2,0,0,1)" }} />;
          })}
        </svg>
        {cols.map((c) => (
          <div key={c.label} className="relative flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="label text-ink-3">{c.label}</span>
              {c.type && (
                <button type="button" onClick={() => onAdd(c.type!)} className="font-mono text-[12px] text-ink-3 hover:text-ink" aria-label={`Add ${c.label.toLowerCase().replace(/s$/, "")}`}>
                  + Add
                </button>
              )}
            </div>
            {c.items.length === 0 && <span className="text-[13px] text-ink-3">None</span>}
            {c.items.map((i) => {
              const linked = flows.filter((f) => f.from === i.key || f.to === i.key).map((f) => (f.from === i.key ? f.to : f.from));
              return (
                <button
                  key={i.key}
                  data-node={i.key}
                  type="button"
                  onClick={() => onSelect(i.key)}
                  aria-pressed={selected === i.key}
                  className={`relative z-[1] rounded-[2px] border p-3 text-left transition-colors duration-[80ms] ${selected === i.key ? "border-cyan/60 bg-elevated" : i.mark === "inferred" ? "border-violet/35 bg-raised hover:border-violet/60" : "border-line-strong bg-raised hover:border-ink-3"}`}
                >
                  <span className="flex items-center justify-between">
                    <span className="font-mono text-[11px] text-ink-3">{i.key}</span>
                    <ProvenanceMark kind={i.mark} />
                  </span>
                  <span className="mt-1 block text-[14px] leading-5 text-ink">{i.title}</span>
                  {linked.length > 0 && <span className="sr-only">Connected to {linked.join(", ")}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Inspector: provenance first, then actions                            */
/* ------------------------------------------------------------------ */

const KIND_TEXT: Record<string, string> = {
  user_stated: "You said this",
  inference: "VISION inferred this",
  assumption: "VISION assumed this",
  derived: "Derived from other items",
  evidence: "Backed by a cited source",
};

function Inspector({ projectId, item, byKey, onSelect, onClose, questions }: { projectId: string; item: Item; byKey: Map<string, Item>; onSelect: (k: string) => void; onClose: () => void; questions: Question[] }) {
  const [editing, setEditing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const { pending, error, run } = useAction();
  const fields = FIELDS[item.type] ?? [];
  const removable = !["Problem", "ProjectContext"].includes(item.type);
  const asks = questions.filter((q) => q.about.includes(item.key));

  return (
    <div className="flex flex-col">
      <div className="border-b border-line p-5">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-[12px] text-cyan">{item.key}</span>
          <span className="label text-ink-3">{TYPE_LABEL[item.type] ?? item.type}</span>
          <button type="button" onClick={onClose} className={`${btnGhost} -mr-2 lg:hidden`} aria-label="Close inspector">
            ✕
          </button>
        </div>
        {editing ? (
          <EditForm projectId={projectId} item={item} fields={fields} onDone={() => setEditing(false)} />
        ) : (
          <>
            <h3 className="mt-3 text-[18px] font-semibold leading-[26px]">{item.type === "Problem" ? String(item.payload.statement) : item.title}</h3>
            {item.type !== "Problem" && item.detail && <p className="mt-2 whitespace-pre-line text-[14px] leading-[22px] text-ink-2">{item.detail}</p>}
            <DetailFields item={item} />
          </>
        )}
      </div>

      <div className="border-b border-line p-5">
        <p className="label text-ink-3">Provenance</p>
        <div className="mt-3">
          <ProvenanceMark kind={item.mark} withLabel size={12} />
        </div>
        <p className="mt-3 text-[14px] leading-[22px] text-ink">{KIND_TEXT[item.provenanceKind] ?? item.provenanceKind}</p>
        {item.basisNote && <blockquote className="mt-2 border-l border-violet/50 pl-3 text-[14px] leading-[22px] text-ink-2">{item.basisNote}</blockquote>}
        <p className="mt-3 text-[13px] text-ink-3">
          Confidence <span className="font-mono text-ink-2">{item.confidence.level}</span>
        </p>
        {item.assumptionRefs.length > 0 && (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
            Rests on
            {item.assumptionRefs.map((k) => (
              <KeyChip key={k} k={k} onClick={() => onSelect(k)} />
            ))}
          </p>
        )}
        {item.producedBy.prompt_version && (
          <p className="mt-2 font-mono text-[11px] text-ink-3">
            {item.producedBy.prompt_version}
            {item.producedBy.model_id ? ` · ${item.producedBy.model_id}` : ""}
          </p>
        )}
        {item.userEdited.length > 0 && <p className="mt-2 text-[13px] text-ink-3">You edited: {item.userEdited.join(", ").replace(/_/g, " ")}</p>}
      </div>

      {asks.length > 0 && (
        <div className="border-b border-line p-5">
          <p className="label text-warning">Open questions about this</p>
          <ul className="mt-2 flex flex-col gap-2">
            {asks.map((q) => (
              <li key={q.key} className="text-[14px] leading-[22px] text-ink-2">
                <a href="#questions" className="font-mono text-[12px] text-ink-3 hover:text-ink">
                  {q.key}
                </a>{" "}
                {q.question}
              </li>
            ))}
          </ul>
        </div>
      )}

      {item.links.length > 0 && (
        <div className="border-b border-line p-5">
          <p className="label text-ink-3">Connections</p>
          <ul className="mt-3 flex flex-col gap-1.5">
            {item.links.map((l) => (
              <li key={`${l.dir}${l.type}${l.key}`} className="flex items-baseline gap-2 text-[13px] text-ink-2">
                <span className="w-[104px] shrink-0 font-mono text-[11px] text-ink-3">{linkText(l.dir, l.type)}</span>
                <button type="button" onClick={() => onSelect(l.key)} className="text-left hover:text-ink">
                  <span className="font-mono text-[12px] text-ink-3">{l.key}</span> {l.title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!editing && (
        <div className="p-5">
          <FormError message={error} />
          {confirmRemove ? (
            <div role="group" aria-label="Confirm removal">
              <p className="text-[14px] leading-[22px] text-ink">Remove {item.key}? It is kept in the history as rejected by you.</p>
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={pending} className={`${btnSecondary} border-error/60 text-error`} onClick={() => run(() => removeItemAction(projectId, item.key), onClose)}>
                  Remove
                </button>
                <button type="button" className={btnGhost} onClick={() => setConfirmRemove(false)}>
                  Keep it
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {item.status !== "confirmed" && (
                <button type="button" disabled={pending} className={btnPrimary} onClick={() => run(() => confirmItemAction(projectId, [item.key]))}>
                  Confirm
                </button>
              )}
              {fields.length > 0 && (
                <button type="button" className={btnSecondary} onClick={() => setEditing(true)}>
                  Edit
                </button>
              )}
              {removable && (
                <button type="button" className={`${btnGhost} text-error hover:text-error`} onClick={() => setConfirmRemove(true)}>
                  Remove
                </button>
              )}
            </div>
          )}
          {item.status === "confirmed" && <p className="mt-3 text-[13px] text-ink-3">Confirmed by you. Engines can only suggest changes to it from now on.</p>}
        </div>
      )}
    </div>
  );
}

function linkText(dir: "in" | "out", type: string) {
  const out: Record<string, string> = { part_of: "part of", derives_from: "derives from", serves: "serves", addresses: "addresses", measured_by: "measured by", performs: "performs", consumes: "consumes", produces: "produces", delivered_to: "delivered to", connects_to: "connects to", assumption_refs: "rests on" };
  const inn: Record<string, string> = { part_of: "includes", derives_from: "source of", serves: "served by", addresses: "addressed by", measured_by: "measures", performs: "performed by", consumes: "used by", produces: "produced by", delivered_to: "receives", connects_to: "connected from", assumption_refs: "supports" };
  return (dir === "out" ? out : inn)[type] ?? type.replace(/_/g, " ");
}

function DetailFields({ item }: { item: Item }) {
  const p = item.payload;
  const rows: [string, string][] = [];
  if (item.type === "Problem") rows.push(["Who is affected", String(p.affected_users)], ["How they cope today", String(p.current_workarounds ?? "Not stated")], ["Why it matters", String(p.impact)]);
  if (item.type === "UserPersona") {
    if ((p.goals as string[]).length) rows.push(["Goals", (p.goals as string[]).join("; ")]);
    if ((p.pain_points as string[]).length) rows.push(["Pain points", (p.pain_points as string[]).join("; ")]);
  }
  if (item.type === "FunctionalRequirement" && p.rationale) rows.push(["Rationale", String(p.rationale)]);
  if (item.type === "SystemInput" && p.example) rows.push(["Example", String(p.example)]);
  if (item.type === "ProjectContext") rows.push(["Purpose", String(p.purpose)], ["Team", `${p.team_size}, ${p.skill_level}`], ["Deadline", String(p.deadline ?? "None given")]);
  if (item.meta.length) rows.push(["", item.meta.join(" · ")]);
  if (!rows.length) return null;
  return (
    <dl className="mt-4 flex flex-col gap-2.5">
      {rows.map(([k, v], i) => (
        <div key={i}>
          {k && <dt className="label text-ink-3">{k}</dt>}
          <dd className={`${k ? "mt-0.5" : ""} text-[14px] leading-[22px] text-ink-2`}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------------------------------------------ */
/* Edit and add                                                         */
/* ------------------------------------------------------------------ */

function valueOf(f: FieldSpec, v: unknown): string | boolean {
  if (f.kind === "boolean") return v === true;
  if (f.kind === "lines") return ((v as string[]) ?? []).join("\n");
  return v == null ? "" : String(v);
}

function Fields({ fields, values, set }: { fields: FieldSpec[]; values: Record<string, string | boolean>; set: (name: string, v: string | boolean) => void }) {
  return (
    <div className="flex flex-col gap-3">
      {fields.map((f) => (
        <label key={f.name} className={f.kind === "boolean" ? "flex items-center gap-2.5 text-[14px] text-ink" : "block"}>
          {f.kind === "boolean" ? (
            <>
              <input type="checkbox" checked={values[f.name] === true} onChange={(e) => set(f.name, e.target.checked)} className="h-4 w-4 accent-[var(--color-cyan)]" />
              {f.label}
            </>
          ) : (
            <>
              <span className="label text-ink-3">{f.label}</span>
              {f.kind === "select" ? (
                <select value={String(values[f.name] ?? "")} onChange={(e) => set(f.name, e.target.value)} className={`${inputCls} h-9`}>
                  {f.options!.map((o) => (
                    <option key={o} value={o}>
                      {o.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              ) : f.kind === "text" ? (
                <input value={String(values[f.name] ?? "")} onChange={(e) => set(f.name, e.target.value)} maxLength={f.max} className={`${inputCls} h-9`} />
              ) : (
                <textarea value={String(values[f.name] ?? "")} onChange={(e) => set(f.name, e.target.value)} rows={f.kind === "lines" ? 4 : 3} className={`${inputCls} resize-y py-2 leading-[22px]`} />
              )}
              {f.hint && <span className="mt-1 block text-[12px] text-ink-3">{f.hint}</span>}
            </>
          )}
        </label>
      ))}
    </div>
  );
}

function EditForm({ projectId, item, fields, onDone }: { projectId: string; item: Item; fields: FieldSpec[]; onDone: () => void }) {
  const [values, setValues] = useState<Record<string, string | boolean>>(() => Object.fromEntries(fields.map((f) => [f.name, valueOf(f, item.payload[f.name])])));
  const { pending, error, run } = useAction();
  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => editItemAction(projectId, item.key, item.version, values), onDone);
      }}
    >
      <Fields fields={fields} values={values} set={(n, v) => setValues((s) => ({ ...s, [n]: v }))} />
      <FormError message={error} />
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" className={btnSecondary} onClick={onDone}>
          Cancel
        </button>
      </div>
      <p className="mt-3 text-[12px] text-ink-3">Saving records it as yours. Engines can then only suggest changes to it.</p>
    </form>
  );
}

function AddForm({ projectId, type, featureKey, features, onDone }: { projectId: string; type: string; featureKey: string | null; features: Item[]; onDone: () => void }) {
  const fields = FIELDS[type] ?? [];
  const [values, setValues] = useState<Record<string, string | boolean>>(() => Object.fromEntries(fields.map((f) => [f.name, f.kind === "boolean" ? false : f.kind === "select" ? (f.options![type === "FunctionalRequirement" || type === "Feature" || type === "Objective" ? 1 : 0] ?? "") : ""])));
  const [feature, setFeature] = useState(featureKey ?? features[0]?.key ?? "");
  const { pending, error, run } = useAction();
  if (!(ADDABLE as readonly string[]).includes(type)) return null;
  return (
    <form
      className="p-5"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addItemAction(projectId, type, values, type === "FunctionalRequirement" ? feature : null), onDone);
      }}
    >
      <div className="flex items-center justify-between">
        <p className="label text-ink-3">Add {TYPE_LABEL[type]?.toLowerCase()}</p>
        <ProvenanceMark kind="user" withLabel />
      </div>
      {type === "FunctionalRequirement" && (
        <label className="mt-4 block">
          <span className="label text-ink-3">Feature</span>
          <select value={feature} onChange={(e) => setFeature(e.target.value)} className={`${inputCls} h-9`}>
            {features.map((f) => (
              <option key={f.key} value={f.key}>
                {f.key} · {f.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="mt-4">
        <Fields fields={fields} values={values} set={(n, v) => setValues((s) => ({ ...s, [n]: v }))} />
      </div>
      <FormError message={error} />
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Adding…" : "Add"}
        </button>
        <button type="button" className={btnSecondary} onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Approve or revise = Checkpoint 1 (D14, Workflow Spec 3.1)            */
/* ------------------------------------------------------------------ */

function DecisionDialog({ kind, projectId, shown, counts, openQuestions, onClose }: { kind: "approve" | "revise"; projectId: string; shown: string[]; counts: Record<Mark, number>; openQuestions: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { pending, error, run } = useAction();
  useLayoutEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="cp1-title" className="m-auto w-[min(540px,calc(100vw-32px))] rounded-[10px] border border-line-strong bg-elevated p-0 text-ink shadow-[0_24px_64px_rgba(0,0,0,0.5)] backdrop:bg-canvas/70 backdrop:backdrop-blur-[4px]">
      <div className="p-6">
        <p className="label text-ink-3">Checkpoint 1</p>
        {kind === "approve" ? (
          <>
            <h2 id="cp1-title" className="mt-2 text-[20px] font-semibold leading-7">
              Approve the reconstruction?
            </h2>
            <ul className="mt-4 flex flex-col gap-2 text-[14px] leading-[22px] text-ink-2">
              <li className="flex items-start gap-2">
                <span className="mt-1">
                  <ProvenanceMark kind="confirmed" />
                </span>
                Everything shown here becomes your confirmed baseline. Later engines build on it and can only suggest changes to it.
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1">
                  <ProvenanceMark kind="inferred" />
                </span>
                {counts.inferred + counts.uncertain} items were inferred or are uncertain. Their provenance stays visible in the blueprint.
              </li>
              {openQuestions > 0 && (
                <li className="flex items-start gap-2">
                  <span className="mt-1">
                    <ProvenanceMark kind="uncertain" />
                  </span>
                  {openQuestions} question{openQuestions > 1 ? "s are" : " is"} still open. They stay open and are listed in §28.
                </li>
              )}
            </ul>
            <p className="mt-4 text-[13px] text-ink-3">Next, GENESIS applies your answers and writes sections 1 to 6. Then Research and validation run: ORACLE searches existing work, COGNITO maps the knowledge you need, VERITAS and QUANTUM judge feasibility, and you decide at Checkpoint 2.</p>
          </>
        ) : (
          <>
            <h2 id="cp1-title" className="mt-2 text-[20px] font-semibold leading-7">
              Reconstruct again?
            </h2>
            <p className="mt-4 text-[14px] leading-[22px] text-ink-2">
              GENESIS reconstructs the idea again, using your answers. Items you confirmed or edited are kept as they are; its other proposals are replaced. This uses about six model calls.
            </p>
          </>
        )}
        <FormError message={error} />
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-6 py-4">
        <button type="button" className={btnSecondary} onClick={() => ref.current?.close()}>
          Keep reviewing
        </button>
        <button type="button" disabled={pending} className={btnPrimary} onClick={() => run(() => decideCp1Action(projectId, kind === "approve" ? "confirm" : "revise", shown), () => ref.current?.close())}>
          {pending ? "Working…" : kind === "approve" ? "Approve reconstruction" : "Reconstruct again"}
        </button>
      </div>
    </dialog>
  );
}
