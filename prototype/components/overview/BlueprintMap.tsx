import type { SectionState } from "@/lib/example";

const STATE_LABEL: Record<SectionState, string> = {
  filled: "Complete",
  shallow: "Shallow — says what is missing",
  pending: "Not yet generated",
  stale: "Needs refresh",
};

function Tick({ state }: { state: SectionState }) {
  // Shape differs per state, so colour is never the only cue.
  if (state === "filled") return <span className="block h-3 w-3 rounded-[1px] bg-ink-2" />;
  if (state === "shallow") return <span className="block h-3 w-3 rounded-[1px] border border-ink-2 bg-[linear-gradient(to_top,var(--color-ink-2)_50%,transparent_50%)]" />;
  if (state === "stale") return <span className="block h-3 w-3 rounded-[1px] border border-warning border-dashed" />;
  return <span className="block h-3 w-3 rounded-[1px] border border-ink-3/60" />;
}

/** The 28 sections at a glance (UX 8.3). Each tick has a text equivalent. */
export function BlueprintMap({ sections }: { sections: { n: number; title: string; part: string; state: SectionState }[] }) {
  const parts = ["I", "II", "III", "IV", "V"];
  const partName: Record<string, string> = {
    I: "Understanding",
    II: "Research & validation",
    III: "Architecture",
    IV: "Analysis & decisions",
    V: "Evolution & plan",
  };
  return (
    <section aria-labelledby="map-h">
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 id="map-h" className="text-[16px] font-semibold leading-6">
          Blueprint map
        </h2>
        <span className="text-[13px] text-ink-3">28 sections, rendered from one Project Model</span>
      </div>
      <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-5">
        {parts.map((p) => (
          <div key={p}>
            <p className="label text-ink-3">
              Part {p}
              <span className="block normal-case tracking-normal text-ink-3/80">{partName[p]}</span>
            </p>
            <ul className="mt-3 flex flex-col gap-1.5">
              {sections
                .filter((s) => s.part === p)
                .map((s) => (
                  <li key={s.n} className="grid grid-cols-[12px_22px_1fr] items-center gap-2" title={`§${s.n} ${s.title}: ${STATE_LABEL[s.state]}`}>
                    <Tick state={s.state} />
                    <span className="font-mono text-[11px] text-ink-3 tabular">§{s.n}</span>
                    <span className={`truncate text-[13px] ${s.state === "pending" ? "text-ink-3" : "text-ink-2"}`}>
                      {s.title}
                      <span className="sr-only">: {STATE_LABEL[s.state]}</span>
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-4 text-[12px] text-ink-3" aria-hidden="true">
        {(Object.keys(STATE_LABEL) as SectionState[]).map((s) => (
          <span key={s} className="flex items-center gap-2">
            <Tick state={s} />
            {STATE_LABEL[s]}
          </span>
        ))}
      </div>
    </section>
  );
}
