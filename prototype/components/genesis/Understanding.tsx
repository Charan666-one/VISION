"use client";

import { useEffect, useState } from "react";
import { btnPrimary } from "../primitives";

/**
 * GENESIS Stage 2: real-progress understanding (UX spec 9).
 * In the product each step is driven by a real engine event. In this prototype
 * the timing is simulated, and the notice says so. No percentages, ever.
 */
const STEPS = [
  { label: "Understanding the idea", result: "Problem identified · PRB-001" },
  { label: "Identifying the project domain", result: "Web app · LLM app · Academic" },
  { label: "Extracting inputs and outputs", result: "3 inputs · 3 processing steps · 3 outputs" },
  { label: "Reconstructing features", result: "4 features · 2 users" },
  { label: "Mapping the initial system", result: "4 conceptual blocks · 3 assumptions" },
];

export function Understanding({ onDone }: { onDone: () => void }) {
  const [done, setDone] = useState(0);

  useEffect(() => {
    if (done >= STEPS.length) return;
    const id = setTimeout(() => setDone((d) => d + 1), 900);
    return () => clearTimeout(id);
  }, [done]);

  const finished = done >= STEPS.length;

  return (
    <div className="mx-auto w-full max-w-[760px] px-6 pb-24 pt-20 sm:pt-28">
      <p className="label text-ink-3">
        <span className="text-eng-gn">GN</span> · GENESIS
      </p>
      <h1 className="mt-4 font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em]">
        {finished ? "Your idea has been reconstructed." : "Understanding your idea"}
      </h1>
      <p className="mt-3 text-[15px] leading-6 text-ink-2">
        {finished
          ? "Review what GENESIS understood. Nothing is final until you approve it."
          : "Each step shows its real result as it completes."}
      </p>

      <ol className="mt-12 border-t border-line" aria-live="polite">
        {STEPS.map((s, i) => {
          const state = i < done ? "done" : i === done ? "active" : "pending";
          return (
            <li key={s.label} className="relative grid grid-cols-[24px_1fr] gap-3 border-b border-line py-4 sm:grid-cols-[24px_280px_1fr]">
              <span aria-hidden="true" className="mt-[3px] flex h-[18px] w-[18px] items-center justify-center">
                {state === "done" ? (
                  <svg width="14" height="14" viewBox="0 0 14 14">
                    <path d="M2.5 7.5 L5.5 10.5 L11.5 3.5" fill="none" stroke="var(--color-success)" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                ) : state === "active" ? (
                  <span className="h-2 w-2 rounded-full bg-cyan" />
                ) : (
                  <span className="h-2 w-2 rounded-full border border-ink-3" />
                )}
              </span>
              <span className={`text-[15px] leading-6 ${state === "pending" ? "text-ink-3" : "text-ink"}`}>
                {s.label}
                <span className="sr-only">: {state === "done" ? "complete" : state === "active" ? "in progress" : "waiting"}</span>
              </span>
              <span className="col-start-2 font-mono text-[13px] leading-6 text-ink-2 sm:col-start-auto">
                {state === "done" ? s.result : state === "active" ? "…" : ""}
              </span>
              {state === "active" && (
                <span aria-hidden="true" className="absolute bottom-[-1px] left-0 h-px w-full overflow-hidden">
                  <span className="block h-px w-1/3 animate-[vision-scan_1.6s_cubic-bezier(0.2,0,0,1)_infinite] bg-cyan/70" />
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <div className="mt-12 flex items-center gap-4">
        <button type="button" onClick={onDone} disabled={!finished} className={btnPrimary}>
          Review the reconstruction
        </button>
        {!finished && (
          <button type="button" onClick={onDone} className="text-[13px] text-ink-3 underline-offset-2 hover:text-ink hover:underline">
            Skip the simulated timing
          </button>
        )}
      </div>
    </div>
  );
}
