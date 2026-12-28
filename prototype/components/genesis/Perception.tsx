"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ASSUMPTIONS,
  BLOCKS,
  FEATURES,
  FLOWS,
  INPUTS,
  OUTPUTS,
  PROBLEM,
  PROCESSING,
  PROJECT,
  USERS,
  type PerceptionItem,
  type Provenance,
} from "@/lib/example";
import { EngineTag, EntityKey, PROVENANCE_LABEL, ProvenanceMark, btnGhost, btnPrimary, btnSecondary } from "../primitives";

type GroupId = "problem" | "users" | "inputs" | "processing" | "outputs" | "features" | "blocks" | "assumptions";

const GROUP_META: Record<GroupId, { title: string; prefix: string; addLabel: string }> = {
  problem: { title: "Problem", prefix: "PRB", addLabel: "" },
  users: { title: "Target users", prefix: "PER", addLabel: "Add user" },
  inputs: { title: "Inputs", prefix: "SIN", addLabel: "Add input" },
  processing: { title: "Processing", prefix: "PRC", addLabel: "Add step" },
  outputs: { title: "Outputs", prefix: "SOUT", addLabel: "Add output" },
  features: { title: "Features", prefix: "FEAT", addLabel: "Add feature" },
  blocks: { title: "Initial system sketch", prefix: "BLK", addLabel: "" },
  assumptions: { title: "Assumptions & uncertainties", prefix: "ASM", addLabel: "Add assumption" },
};

const INDEX: { n: number; label: string; anchor: string }[] = [
  { n: 1, label: "Project identity", anchor: "identity" },
  { n: 2, label: "Classification", anchor: "identity" },
  { n: 3, label: "Problem", anchor: "problem" },
  { n: 4, label: "Target users", anchor: "users" },
  { n: 5, label: "Inputs", anchor: "ipo" },
  { n: 6, label: "Processing", anchor: "ipo" },
  { n: 7, label: "Outputs", anchor: "ipo" },
  { n: 8, label: "Features", anchor: "features" },
  { n: 9, label: "Component relationships", anchor: "blocks" },
  { n: 10, label: "Assumptions & uncertainties", anchor: "assumptions" },
];

const QUESTION_BUDGET = 7; // D14

/** The 10 elements, shown nested under "Understanding" in the left region. */
export function PerceptionIndex() {
  return (
    <ol className="flex flex-col">
      {INDEX.map((e) => (
        <li key={e.n}>
          <a
            href={`#${e.anchor}`}
            className="grid h-7 grid-cols-[22px_1fr] items-center rounded-[6px] px-2 text-[13px] text-ink-2 hover:bg-elevated/60 hover:text-ink"
          >
            <span className="font-mono text-[10.5px] text-ink-3">{String(e.n).padStart(2, "0")}</span>
            <span className="truncate">{e.label}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}

export function Perception() {
  const router = useRouter();
  const [groups, setGroups] = useState<Record<GroupId, PerceptionItem[]>>({
    problem: [PROBLEM],
    users: USERS,
    inputs: INPUTS,
    processing: PROCESSING,
    outputs: OUTPUTS,
    features: FEATURES,
    blocks: BLOCKS,
    assumptions: ASSUMPTIONS,
  });
  const [selected, setSelected] = useState<string | null>("PRC-002");
  const [editing, setEditing] = useState(false);
  const [clarifying, setClarifying] = useState(false);
  const [questionsUsed, setQuestionsUsed] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const all = useMemo(() => Object.values(groups).flat(), [groups]);
  const find = useCallback(
    (key: string | null) => {
      if (!key) return null;
      for (const [g, items] of Object.entries(groups) as [GroupId, PerceptionItem[]][]) {
        const item = items.find((i) => i.key === key);
        if (item) return { group: g, item };
      }
      return null;
    },
    [groups],
  );
  const current = find(selected);

  const counts = useMemo(() => {
    const c: Record<Provenance, number> = { user: 0, inferred: 0, confirmed: 0, uncertain: 0 };
    all.forEach((i) => c[i.provenance]++);
    return c;
  }, [all]);

  function update(key: string, patch: Partial<PerceptionItem>) {
    setGroups((gs) => {
      const next = { ...gs };
      (Object.keys(next) as GroupId[]).forEach((g) => {
        next[g] = next[g].map((i) => (i.key === key ? { ...i, ...patch } : i));
      });
      return next;
    });
  }

  function select(key: string) {
    setSelected(key);
    setEditing(false);
    setClarifying(false);
  }

  function remove(key: string) {
    setGroups((gs) => {
      const next = { ...gs };
      (Object.keys(next) as GroupId[]).forEach((g) => (next[g] = next[g].filter((i) => i.key !== key)));
      return next;
    });
    setLog((l) => [`Removed ${key}`, ...l]);
    setSelected(null);
  }

  function add(group: GroupId) {
    const prefix = GROUP_META[group].prefix;
    const used = all.filter((i) => i.key.startsWith(prefix + "-")).map((i) => Number(i.key.split("-")[1]));
    const key = `${prefix}-${String(Math.max(0, ...used) + 1).padStart(3, "0")}`;
    const item: PerceptionItem = { key, label: "New item", detail: "", provenance: "user" };
    setGroups((gs) => ({ ...gs, [group]: [...gs[group], item] }));
    setSelected(key);
    setEditing(true);
    setClarifying(false);
  }

  function answer(key: string, choice: "keep" | "drop" | "assume") {
    setQuestionsUsed((q) => q + 1);
    if (choice === "keep") {
      update(key, { provenance: "confirmed", note: undefined });
      setLog((l) => [`${key}: kept and confirmed`, ...l]);
    } else if (choice === "drop") {
      remove(key);
    } else {
      update(key, { provenance: "inferred", note: "Kept as a labelled assumption: you let VISION assume." });
      setLog((l) => [`${key}: VISION assumes it is in scope`, ...l]);
    }
    setClarifying(false);
  }

  const unreviewed = counts.inferred + counts.uncertain;

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      {/* CENTER: the reconstruction */}
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[960px] px-6 pb-32 pt-8">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <EngineTag code="GN" />
            <span className="font-mono text-[12px] tracking-[0.04em] text-cyan">WAITING FOR YOU · CHECKPOINT 1</span>
          </div>

          {/* 1–2 Identity and classification */}
          <section id="identity" className="mt-6 scroll-mt-6" aria-label="Project identity and classification">
            <div className="flex items-start gap-3">
              <h1 className="font-display text-[36px] font-medium leading-[42px] tracking-[-0.01em]">{PROJECT.name}</h1>
              <span className="mt-3">
                <ProvenanceMark kind="inferred" />
              </span>
            </div>
            <p className="mt-2 max-w-[640px] text-[17px] leading-7 text-ink-2">{PROJECT.oneLine}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {PROJECT.classification.map((c) => (
                <span key={c} className="rounded-[2px] border border-line-strong px-2 py-0.5 font-mono text-[12px] text-ink-2">
                  {c}
                </span>
              ))}
              <span className="ml-1 text-[13px] text-ink-3">
                Deadline {PROJECT.context.deadline} · team of {PROJECT.context.team} · {PROJECT.context.skill}
              </span>
            </div>
          </section>

          {/* Provenance summary */}
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-line py-3" aria-label="Provenance summary">
            {(["user", "inferred", "confirmed", "uncertain"] as Provenance[]).map((p) => (
              <span key={p} className="flex items-center gap-2 text-[13px] text-ink-2">
                <ProvenanceMark kind={p} />
                {PROVENANCE_LABEL[p]}
                <span className="font-mono text-ink tabular">{counts[p]}</span>
              </span>
            ))}
            <span className="ml-auto font-mono text-[12px] text-ink-3 tabular">
              Questions used {questionsUsed} / {QUESTION_BUDGET}
            </span>
          </div>

          {/* 3 Problem */}
          <Group id="problem" title="Problem" n={3}>
            {groups.problem.map((i) => (
              <button
                key={i.key}
                type="button"
                onClick={() => select(i.key)}
                className={`block w-full rounded-[6px] p-3 text-left transition-colors duration-[80ms] ${selected === i.key ? "bg-elevated" : "hover:bg-raised"}`}
              >
                <span className="flex items-center gap-2">
                  <ProvenanceMark kind={i.provenance} />
                  <EntityKey k={i.key} active={selected === i.key} />
                  <span className="text-[15px] font-semibold text-ink">{i.label}</span>
                </span>
                <span className="mt-1.5 block max-w-[720px] text-[15px] leading-6 text-ink-2">{i.detail}</span>
              </button>
            ))}
          </Group>

          {/* 4 Users */}
          <Group id="users" title="Target users" n={4} onAdd={() => add("users")} addLabel="Add user">
            <Rows items={groups.users} selected={selected} onSelect={select} />
          </Group>

          {/* 5–7 Input → Processing → Output band (centrepiece) */}
          <IPOBand groups={groups} selected={selected} onSelect={select} onAdd={add} />

          {/* 8 Features */}
          <Group id="features" title="Features" n={8} onAdd={() => add("features")} addLabel="Add feature">
            <Rows items={groups.features} selected={selected} onSelect={select} />
          </Group>

          {/* 9 Initial component relationships */}
          <Group id="blocks" title="Initial system sketch" n={9}>
            <div className="flex flex-wrap items-center gap-y-3">
              {groups.blocks.map((b, i) => (
                <div key={b.key} className="flex items-center">
                  {i > 0 && <span className="h-px w-6 bg-ink-3/60 sm:w-10" aria-hidden="true" />}
                  <button
                    type="button"
                    onClick={() => select(b.key)}
                    className={`flex items-center gap-2 rounded-[2px] border px-3 py-2 text-[14px] transition-colors duration-[80ms] ${
                      selected === b.key ? "border-cyan/60 bg-elevated text-ink" : "border-line-strong bg-raised text-ink hover:border-ink-3"
                    }`}
                  >
                    <ProvenanceMark kind={b.provenance} />
                    <span className="font-mono text-[11px] text-ink-3">{b.key}</span>
                    {b.label}
                  </button>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[13px] text-ink-3">
              A sketch, not the architecture. ATLAS designs the real components after research and validation.
            </p>
          </Group>

          {/* 10 Assumptions & uncertainties */}
          <Group id="assumptions" title="Assumptions & uncertainties" n={10} onAdd={() => add("assumptions")} addLabel="Add assumption">
            <Rows items={groups.assumptions} selected={selected} onSelect={select} showNote />
          </Group>

          {log.length > 0 && (
            <div className="mt-10 border-t border-line pt-4">
              <p className="label text-ink-3">Decision log · this checkpoint</p>
              <ul className="mt-2 font-mono text-[12px] leading-5 text-ink-2">
                {log.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Approve bar */}
        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-line-strong bg-elevated px-6 py-3">
          <span className="text-[14px] text-ink">Checkpoint 1 · Idea baseline</span>
          <span className="text-[13px] text-ink-3">
            {unreviewed > 0 ? `${unreviewed} items inferred or uncertain` : "Everything reviewed"}
          </span>
          <button type="button" className={`${btnPrimary} ml-auto`} onClick={() => dialogRef.current?.showModal()}>
            Approve reconstruction
          </button>
        </div>
      </div>

      {/* RIGHT: contextual inspector */}
      <aside aria-label="Inspector" className="hidden w-[360px] shrink-0 overflow-y-auto border-l border-line bg-raised lg:block">
        {current ? (
          <Inspector
            key={current.item.key + String(editing)}
            item={current.item}
            groupTitle={GROUP_META[current.group].title}
            editing={editing}
            clarifying={clarifying}
            questionsLeft={QUESTION_BUDGET - questionsUsed}
            onEdit={() => setEditing(true)}
            onCancel={() => setEditing(false)}
            onSave={(label, detail) => {
              update(current.item.key, { label, detail, provenance: "confirmed", note: undefined });
              setLog((l) => [`${current.item.key}: edited and confirmed`, ...l]);
              setEditing(false);
            }}
            onConfirm={() => {
              update(current.item.key, { provenance: "confirmed", note: undefined });
              setLog((l) => [`${current.item.key}: confirmed`, ...l]);
            }}
            onClarify={() => setClarifying(true)}
            onAnswer={(c) => answer(current.item.key, c)}
            onRemove={() => remove(current.item.key)}
            canRemove={current.group !== "problem"}
          />
        ) : (
          <div className="p-6">
            <p className="label text-ink-3">Inspector</p>
            <p className="mt-3 text-[14px] leading-[22px] text-ink-2">
              Select any element to see where it came from, then confirm, edit, clarify or remove it.
            </p>
          </div>
        )}
      </aside>

      {/* Approval dialog = Checkpoint 1 (D14) */}
      <dialog
        ref={dialogRef}
        aria-labelledby="approve-title"
        className="m-auto w-[min(520px,calc(100vw-32px))] rounded-[10px] border border-line-strong bg-elevated p-0 text-ink shadow-[0_24px_64px_rgba(0,0,0,0.5)] backdrop:bg-canvas/70 backdrop:backdrop-blur-[4px]"
      >
        <div className="p-6">
          <p className="label text-ink-3">Checkpoint 1</p>
          <h2 id="approve-title" className="mt-2 text-[20px] font-semibold leading-7">
            Approve the reconstruction?
          </h2>
          <ul className="mt-4 flex flex-col gap-2 text-[14px] leading-[22px] text-ink-2">
            <li className="flex items-center gap-2">
              <ProvenanceMark kind="inferred" />
              {counts.inferred} inferred items stay as VISION&apos;s proposals. You can change them later.
            </li>
            <li className="flex items-center gap-2">
              <ProvenanceMark kind="uncertain" />
              {counts.uncertain} uncertain items become labelled assumptions in §11.
            </li>
            <li className="flex items-center gap-2">
              <ProvenanceMark kind="confirmed" />
              {counts.user + counts.confirmed} items are yours or confirmed by you.
            </li>
          </ul>
          <p className="mt-4 text-[13px] text-ink-3">Next: ORACLE researches existing work while COGNITO maps the knowledge you need.</p>
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-6 py-4">
          <button type="button" className={btnSecondary} onClick={() => dialogRef.current?.close()}>
            Keep reviewing
          </button>
          <button
            type="button"
            className={btnPrimary}
            onClick={() => {
              dialogRef.current?.close();
              router.push("/projects/studymate?moment=after-cp1");
            }}
          >
            Approve reconstruction
          </button>
        </div>
      </dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Group({
  id,
  title,
  n,
  children,
  onAdd,
  addLabel,
}: {
  id: string;
  title: string;
  n: number;
  children: React.ReactNode;
  onAdd?: () => void;
  addLabel?: string;
}) {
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
      {children}
    </section>
  );
}

function Rows({
  items,
  selected,
  onSelect,
  showNote = false,
}: {
  items: PerceptionItem[];
  selected: string | null;
  onSelect: (k: string) => void;
  showNote?: boolean;
}) {
  return (
    <ul className="border-t border-line">
      {items.map((i) => (
        <li key={i.key} className="border-b border-line">
          <button
            type="button"
            onClick={() => onSelect(i.key)}
            aria-pressed={selected === i.key}
            className={`grid w-full grid-cols-[16px_76px_1fr] items-baseline gap-3 px-2 py-3 text-left transition-colors duration-[80ms] sm:grid-cols-[16px_84px_200px_1fr] ${
              selected === i.key ? "bg-elevated" : "hover:bg-raised"
            }`}
          >
            <ProvenanceMark kind={i.provenance} />
            <span className={`font-mono text-[12px] ${selected === i.key ? "text-cyan" : "text-ink-3"}`}>{i.key}</span>
            <span className="text-[15px] text-ink">{i.label}</span>
            <span className="col-span-3 text-[14px] leading-[22px] text-ink-2 sm:col-span-1">
              {i.detail}
              {showNote && i.note && <span className="mt-1 block text-warning">{i.note}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* Input → Processing → Output band with measured construction lines    */
/* ------------------------------------------------------------------ */

function IPOBand({
  groups,
  selected,
  onSelect,
  onAdd,
}: {
  groups: Record<GroupId, PerceptionItem[]>;
  selected: string | null;
  onSelect: (k: string) => void;
  onAdd: (g: GroupId) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<{ id: string; d: string; from: string; to: string }[]>([]);

  const measure = useCallback(() => {
    const root = ref.current;
    if (!root) return;
    const box = root.getBoundingClientRect();
    const rect = (k: string) => root.querySelector<HTMLElement>(`[data-node="${k}"]`)?.getBoundingClientRect();
    const out: { id: string; d: string; from: string; to: string }[] = [];
    for (const f of FLOWS) {
      const a = rect(f.from);
      const b = rect(f.to);
      if (!a || !b) continue;
      if (Math.abs(a.left - b.left) < 4) {
        // Same column: short vertical line on the left edge.
        const x = a.left - box.left + 14;
        out.push({ id: f.from + f.to, from: f.from, to: f.to, d: `M${x} ${a.bottom - box.top} V${b.top - box.top}` });
      } else {
        const x1 = a.right - box.left;
        const y1 = a.top + a.height / 2 - box.top;
        const x2 = b.left - box.left;
        const y2 = b.top + b.height / 2 - box.top;
        const dx = (x2 - x1) / 2;
        out.push({ id: f.from + f.to, from: f.from, to: f.to, d: `M${x1} ${y1} C${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}` });
      }
    }
    setPaths(out);
  }, []);

  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [measure, groups]);

  const cols: { g: GroupId; label: string; n: number }[] = [
    { g: "inputs", label: "Inputs", n: 5 },
    { g: "processing", label: "Processing", n: 6 },
    { g: "outputs", label: "Outputs", n: 7 },
  ];

  return (
    <section id="ipo" aria-labelledby="ipo-h" className="mt-12 scroll-mt-6">
      <div className="mb-3 flex items-baseline gap-3">
        <span className="font-mono text-[11px] text-ink-3">05–07</span>
        <h2 id="ipo-h" className="text-[16px] font-semibold leading-6">
          How the system works
        </h2>
        <span className="text-[13px] text-ink-3">Lines show what each step consumes and produces.</span>
      </div>

      <div ref={ref} className="relative grid grid-cols-1 gap-8 rounded-[10px] border border-line p-5 md:grid-cols-3 md:gap-14">
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 hidden h-full w-full overflow-visible md:block">
          {paths.map((p) => {
            const on = selected === p.from || selected === p.to;
            return (
              <path
                key={p.id}
                d={p.d}
                fill="none"
                stroke={on ? "var(--color-cyan)" : "var(--color-ink-3)"}
                strokeOpacity={on ? 1 : 0.55}
                strokeWidth={1}
                style={{ transition: "stroke 140ms cubic-bezier(0.2,0,0,1)" }}
              />
            );
          })}
        </svg>

        {cols.map((c) => (
          <div key={c.g} className="relative flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="label text-ink-3">{c.label}</span>
              <button type="button" onClick={() => onAdd(c.g)} className="font-mono text-[12px] text-ink-3 hover:text-ink" aria-label={`Add ${c.label.toLowerCase()} item`}>
                + Add
              </button>
            </div>
            {groups[c.g].map((i) => {
              const linked = FLOWS.filter((f) => f.from === i.key || f.to === i.key).map((f) => (f.from === i.key ? f.to : f.from));
              return (
                <button
                  key={i.key}
                  data-node={i.key}
                  type="button"
                  onClick={() => onSelect(i.key)}
                  aria-pressed={selected === i.key}
                  className={`relative z-[1] rounded-[2px] border p-3 text-left transition-colors duration-[80ms] ${
                    selected === i.key
                      ? "border-cyan/60 bg-elevated"
                      : i.provenance === "inferred"
                        ? "border-violet/35 bg-raised hover:border-violet/60"
                        : "border-line-strong bg-raised hover:border-ink-3"
                  }`}
                >
                  <span className="flex items-center justify-between">
                    <span className="font-mono text-[11px] text-ink-3">{i.key}</span>
                    <ProvenanceMark kind={i.provenance} />
                  </span>
                  <span className="mt-1 block text-[14px] leading-5 text-ink">{i.label}</span>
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

function Inspector({
  item,
  groupTitle,
  editing,
  clarifying,
  questionsLeft,
  onEdit,
  onCancel,
  onSave,
  onConfirm,
  onClarify,
  onAnswer,
  onRemove,
  canRemove,
}: {
  item: PerceptionItem;
  groupTitle: string;
  editing: boolean;
  clarifying: boolean;
  questionsLeft: number;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (label: string, detail: string) => void;
  onConfirm: () => void;
  onClarify: () => void;
  onAnswer: (c: "keep" | "drop" | "assume") => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const [label, setLabel] = useState(item.label);
  const [detail, setDetail] = useState(item.detail);
  const linked = FLOWS.filter((f) => f.from === item.key || f.to === item.key);

  return (
    <div className="flex flex-col">
      <div className="border-b border-line p-5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[12px] text-cyan">{item.key}</span>
          <span className="label text-ink-3">{groupTitle}</span>
        </div>
        {editing ? (
          <div className="mt-4 flex flex-col gap-3">
            <label className="block">
              <span className="label text-ink-3">Name</span>
              <input
                autoFocus
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="mt-1.5 block h-9 w-full rounded-[6px] border border-line-strong bg-canvas px-3 text-[14px] focus:border-cyan focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="label text-ink-3">Description</span>
              <textarea
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                rows={4}
                className="mt-1.5 block w-full resize-none rounded-[6px] border border-line-strong bg-canvas px-3 py-2 text-[14px] leading-[22px] focus:border-cyan focus:outline-none"
              />
            </label>
            <div className="flex gap-2">
              <button type="button" className={btnPrimary} onClick={() => onSave(label.trim() || item.label, detail.trim())}>
                Save
              </button>
              <button type="button" className={btnSecondary} onClick={onCancel}>
                Cancel
              </button>
            </div>
            <p className="text-[12px] text-ink-3">Saving marks it as confirmed by you.</p>
          </div>
        ) : (
          <>
            <h3 className="mt-3 text-[18px] font-semibold leading-[26px]">{item.label}</h3>
            {item.detail && <p className="mt-2 text-[14px] leading-[22px] text-ink-2">{item.detail}</p>}
          </>
        )}
      </div>

      {/* Provenance (D3) */}
      <div className="border-b border-line p-5">
        <p className="label text-ink-3">Provenance</p>
        <div className="mt-3">
          <ProvenanceMark kind={item.provenance} withLabel size={12} />
        </div>
        {item.source && (
          <blockquote className="mt-3 border-l border-violet/50 pl-3 text-[14px] leading-[22px] text-ink-2">
            From your words: <span className="text-ink">“{item.source}”</span>
          </blockquote>
        )}
        {!item.source && item.provenance === "inferred" && (
          <p className="mt-3 text-[13px] text-ink-3">Inferred from the project type, not from a specific phrase.</p>
        )}
        {item.note && <p className="mt-3 text-[13px] leading-5 text-warning">{item.note}</p>}
      </div>

      {linked.length > 0 && (
        <div className="border-b border-line p-5">
          <p className="label text-ink-3">Connections</p>
          <ul className="mt-3 flex flex-col gap-1.5 font-mono text-[12px] text-ink-2">
            {linked.map((f) => (
              <li key={f.from + f.to}>
                {f.from === item.key ? `→ feeds ${f.to}` : `← fed by ${f.from}`}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Clarify: one targeted question, counts toward the budget (D14) */}
      {clarifying && (
        <div className="border-b border-line bg-elevated p-5" role="group" aria-label="Clarifying question">
          <p className="label text-eng-gn">GENESIS asks</p>
          <p className="mt-2 text-[15px] leading-6">{item.note ?? `Is “${item.label}” right for this project?`}</p>
          <div className="mt-4 flex flex-col gap-2">
            <button type="button" className={btnSecondary} onClick={() => onAnswer("keep")}>
              Yes, keep it
            </button>
            <button type="button" className={btnSecondary} onClick={() => onAnswer("drop")}>
              No, remove it
            </button>
            <button type="button" className={btnGhost} onClick={() => onAnswer("assume")}>
              Let VISION assume
            </button>
          </div>
          <p className="mt-3 font-mono text-[11px] text-ink-3">{questionsLeft} questions left in this round</p>
        </div>
      )}

      {!editing && (
        <div className="flex flex-wrap gap-2 p-5">
          {item.provenance !== "confirmed" && item.provenance !== "user" && (
            <button type="button" className={btnPrimary} onClick={onConfirm}>
              Confirm
            </button>
          )}
          <button type="button" className={btnSecondary} onClick={onEdit}>
            Edit
          </button>
          {!clarifying && questionsLeft > 0 && (
            <button type="button" className={btnSecondary} onClick={onClarify}>
              Clarify
            </button>
          )}
          {canRemove && (
            <button type="button" className={`${btnGhost} text-error hover:text-error`} onClick={onRemove}>
              Remove
            </button>
          )}
        </div>
      )}
    </div>
  );
}
