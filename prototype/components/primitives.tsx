import Link from "next/link";
import { ENGINES, type EngineCode, type Provenance } from "@/lib/example";

/* ------------------------------------------------------------------ */
/* Provenance mark: shape + colour + text, never colour alone (UX 9)    */
/* ------------------------------------------------------------------ */

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  user: "User-provided",
  inferred: "AI-inferred",
  confirmed: "User-confirmed",
  uncertain: "Uncertain",
};

export function ProvenanceMark({
  kind,
  withLabel = false,
  size = 10,
}: {
  kind: Provenance;
  withLabel?: boolean;
  size?: number;
}) {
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
    uncertain: (
      <circle
        cx={r}
        cy={r}
        r={r - 1.25}
        fill="none"
        stroke="var(--color-warning)"
        strokeWidth={1.5}
        strokeDasharray="2 1.6"
      />
    ),
  }[kind];

  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="shrink-0">
        {shape}
      </svg>
      {withLabel ? (
        <span className="text-[13px] leading-5 text-ink-2">{PROVENANCE_LABEL[kind]}</span>
      ) : (
        <span className="sr-only">{PROVENANCE_LABEL[kind]}</span>
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Entity key: mono chip; clicking opens the inspector                  */
/* ------------------------------------------------------------------ */

export function EntityKey({
  k,
  onClick,
  active = false,
}: {
  k: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const cls =
    "inline-flex h-5 items-center rounded-[2px] border px-1.5 font-mono text-[12px] leading-none tabular transition-colors duration-[80ms] " +
    (active
      ? "border-cyan/60 text-cyan"
      : "border-line-strong text-ink-2 hover:border-cyan/50 hover:text-ink");
  if (!onClick) return <span className={cls}>{k}</span>;
  return (
    <button type="button" onClick={onClick} className={cls} aria-label={`Inspect ${k}`}>
      {k}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Engine tag: 6px colour mark + two-letter code + name (UX 10)         */
/* ------------------------------------------------------------------ */

const ENGINE_COLOR: Record<EngineCode, string> = {
  GN: "bg-eng-gn", CG: "bg-eng-cg", OR: "bg-eng-or", VR: "bg-eng-vr", NX: "bg-eng-nx",
  AT: "bg-eng-at", QT: "bg-eng-qt", HL: "bg-eng-hl", EV: "bg-eng-ev", VC: "bg-eng-vc",
};

export function EngineTag({ code, showName = true }: { code: EngineCode; showName?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[12px] leading-4 tracking-[0.04em] text-ink-2">
      <span className={`h-1.5 w-1.5 rounded-[1px] ${ENGINE_COLOR[code]}`} aria-hidden="true" />
      <span className="text-ink">{code}</span>
      {showName && <span>{ENGINES[code].name}</span>}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Stage line: the four checkpoints (D14)                               */
/* ------------------------------------------------------------------ */

const CHECKPOINTS = ["Idea baseline", "Feasibility", "Key decisions", "Proposals"];

/** done = number of checkpoints completed; waiting = whether the next one is waiting for the user. */
export function StageLine({ done, waiting, compact = false }: { done: number; waiting: boolean; compact?: boolean }) {
  return (
    <ol className="flex items-center" aria-label="Workflow checkpoints">
      {CHECKPOINTS.map((name, i) => {
        const state = i < done ? "done" : i === done && waiting ? "waiting" : i === done ? "running" : "future";
        return (
          <li key={name} className="flex items-center">
            {i > 0 && (
              <span
                className={`mx-1.5 h-px ${compact ? "w-4" : "w-8"} ${i <= done ? "bg-ink-3" : "bg-line-strong"}`}
                aria-hidden="true"
              />
            )}
            <span className="flex items-center gap-1.5" title={`Checkpoint ${i + 1}: ${name}`}>
              <span
                aria-hidden="true"
                className={
                  "block h-2 w-2 rounded-full " +
                  (state === "done"
                    ? "bg-ink-2"
                    : state === "waiting"
                      ? "bg-cyan ring-4 ring-cyan/15"
                      : "border border-ink-3")
                }
              />
              {!compact && (
                <span className={`text-[13px] leading-5 ${state === "waiting" ? "text-ink" : "text-ink-3"}`}>{name}</span>
              )}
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

/* ------------------------------------------------------------------ */
/* Prototype notice: honesty rule (brief rule 10)                       */
/* ------------------------------------------------------------------ */

export function PrototypeNotice({ scenario }: { scenario?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-raised px-4 py-1.5 text-[12px] leading-4 text-ink-3">
      <span className="label text-warning">Design prototype</span>
      <span>Example project with illustrative data — written by hand, not generated by VISION.</span>
      {scenario && <span className="text-ink-2">Scenario: {scenario}</span>}
      <Link href="/" className="ml-auto underline-offset-2 hover:text-ink hover:underline">
        Prototype index
      </Link>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Buttons                                                              */
/* ------------------------------------------------------------------ */

export const btnPrimary =
  "inline-flex h-9 items-center justify-center rounded-[6px] bg-cyan px-4 text-[14px] font-medium text-canvas transition-[filter] duration-[80ms] hover:brightness-110 disabled:cursor-not-allowed disabled:bg-elevated disabled:text-ink-3 disabled:hover:brightness-100";
export const btnSecondary =
  "inline-flex h-9 items-center justify-center rounded-[6px] border border-line-strong px-4 text-[14px] text-ink transition-colors duration-[80ms] hover:border-ink-3 hover:bg-elevated";
export const btnGhost =
  "inline-flex h-8 items-center justify-center rounded-[6px] px-2.5 text-[13px] text-ink-2 transition-colors duration-[80ms] hover:bg-elevated hover:text-ink";
