import type { Mark } from "@/lib/view";

/* Provenance mark: shape + colour + text, never colour alone (UX spec 9) */

export const MARK_LABEL: Record<Mark, string> = {
  user: "User-provided",
  inferred: "AI-inferred",
  confirmed: "User-confirmed",
  uncertain: "Uncertain",
};

export function ProvenanceMark({ kind, withLabel = false, size = 10 }: { kind: Mark; withLabel?: boolean; size?: number }) {
  const r = size / 2;
  const shape = {
    user: <circle cx={r} cy={r} r={r - 1} fill="var(--color-ink)" />,
    inferred: <circle cx={r} cy={r} r={r - 1.25} fill="none" stroke="var(--color-violet)" strokeWidth={1.5} />,
    confirmed: (
      <>
        <circle cx={r} cy={r} r={r - 1} fill="none" stroke="var(--color-success)" strokeWidth={1.5} />
        <path
          d={`M${size * 0.3} ${size * 0.52} L${size * 0.45} ${size * 0.66} L${size * 0.72} ${size * 0.36}`}
          fill="none"
          stroke="var(--color-success)"
          strokeWidth={1.4}
          strokeLinecap="round"
        />
      </>
    ),
    uncertain: <circle cx={r} cy={r} r={r - 1.25} fill="none" stroke="var(--color-warning)" strokeWidth={1.5} strokeDasharray="2 1.6" />,
  }[kind];
  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="shrink-0">
        {shape}
      </svg>
      {withLabel ? <span className="text-[13px] leading-5 text-ink-2">{MARK_LABEL[kind]}</span> : <span className="sr-only">{MARK_LABEL[kind]}</span>}
    </span>
  );
}

/* Engine tag: 6px colour mark + two-letter code + name (UX spec 10) */

export const ENGINES = {
  GN: "GENESIS", CG: "COGNITO", OR: "ORACLE", VR: "VERITAS", NX: "NEXUS",
  AT: "ATLAS", QT: "QUANTUM", HL: "HOLO", EV: "EVOLVE", VC: "VISION CORE",
} as const;
export type EngineCode = keyof typeof ENGINES;

const ENGINE_COLOR: Record<EngineCode, string> = {
  GN: "bg-eng-gn", CG: "bg-eng-cg", OR: "bg-eng-or", VR: "bg-eng-vr", NX: "bg-eng-nx",
  AT: "bg-eng-at", QT: "bg-eng-qt", HL: "bg-eng-hl", EV: "bg-eng-ev", VC: "bg-eng-vc",
};

export function EngineTag({ code, showName = true }: { code: EngineCode; showName?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[12px] leading-4 tracking-[0.04em] text-ink-2">
      <span className={`h-1.5 w-1.5 rounded-[1px] ${ENGINE_COLOR[code]}`} aria-hidden="true" />
      <span className="text-ink">{code}</span>
      {showName && <span>{ENGINES[code]}</span>}
    </span>
  );
}

/* Stage line: the four checkpoints (D14) */

export const CHECKPOINT_NAMES = ["Idea baseline", "Feasibility", "Key decisions", "Proposals"];

export function StageLine({ done, waiting, compact = false }: { done: number; waiting: boolean; compact?: boolean }) {
  return (
    <ol className="flex items-center" aria-label="Workflow checkpoints">
      {CHECKPOINT_NAMES.map((name, i) => {
        const state = i < done ? "done" : i === done && waiting ? "waiting" : i === done ? "running" : "future";
        return (
          <li key={name} className="flex items-center">
            {i > 0 && <span className={`mx-1.5 h-px ${compact ? "w-4" : "w-8"} ${i <= done ? "bg-ink-3" : "bg-line-strong"}`} aria-hidden="true" />}
            <span className="flex items-center gap-1.5" title={`Checkpoint ${i + 1}: ${name}`}>
              <span
                aria-hidden="true"
                className={"block h-2 w-2 rounded-full " + (state === "done" ? "bg-ink-2" : state === "waiting" ? "bg-cyan ring-4 ring-cyan/15" : "border border-ink-3")}
              />
              {!compact && <span className={`text-[13px] leading-5 ${state === "waiting" ? "text-ink" : "text-ink-3"}`}>{name}</span>}
              <span className="sr-only">
                Checkpoint {i + 1}, {name}: {state === "done" ? "complete" : state === "waiting" ? "waiting for you" : state === "running" ? "in progress" : "not started"}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/* Execution status label (UX spec 8.4): mono, from real state, never a percentage */

export function StatusLabel({ tone, children }: { tone: "cyan" | "muted" | "warning" | "error" | "success"; children: React.ReactNode }) {
  const color = { cyan: "text-cyan", muted: "text-ink-3", warning: "text-warning", error: "text-error", success: "text-success" }[tone];
  return <span className={`font-mono text-[12px] uppercase tracking-[0.04em] ${color}`}>{children}</span>;
}

/* Buttons */

export const btnPrimary =
  "inline-flex h-9 items-center justify-center rounded-[6px] bg-cyan px-4 text-[14px] font-medium text-canvas transition-[filter] duration-[80ms] hover:brightness-110 disabled:cursor-not-allowed disabled:bg-elevated disabled:text-ink-3 disabled:hover:brightness-100";
export const btnSecondary =
  "inline-flex h-9 items-center justify-center rounded-[6px] border border-line-strong px-4 text-[14px] text-ink transition-colors duration-[80ms] hover:border-ink-3 hover:bg-elevated disabled:cursor-not-allowed disabled:border-dashed disabled:border-line disabled:text-ink-3 disabled:hover:bg-transparent";
export const btnGhost =
  "inline-flex h-8 items-center justify-center rounded-[6px] px-2.5 text-[13px] text-ink-2 transition-colors duration-[80ms] hover:bg-elevated hover:text-ink disabled:cursor-not-allowed disabled:text-ink-3";

export const inputCls =
  "mt-1.5 block w-full rounded-[6px] border border-line-strong bg-canvas px-3 text-[14px] text-ink placeholder:text-ink-3 focus:border-cyan focus:outline-none";

export function VisionMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true">
      <rect x="1.5" y="1.5" width="15" height="15" rx="1" fill="none" stroke="var(--color-ink-2)" strokeWidth="1" />
      <path d="M1.5 9 H16.5 M9 1.5 V16.5" stroke="var(--color-line-strong)" strokeWidth="1" />
      <circle cx="9" cy="9" r="2.25" fill="var(--color-cyan)" />
    </svg>
  );
}

export function FormError({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-3 text-[13px] leading-5 text-error">
      {message}
    </p>
  );
}
