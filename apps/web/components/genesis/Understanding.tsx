import type { ProjectView } from "@/lib/view";
import { RestateIdea, StageProblem } from "../StatusPanel";

/**
 * GENESIS Stage 2 (UX spec 9): five steps, each driven by a real job or progress event, each
 * showing the real result once done. No percentages; the page updates from the live stream.
 */
export function Understanding({ view }: { view: ProjectView }) {
  const w = view.workflow;
  const stopped = w.status === "incomplete" || w.status === "paused_budget" || w.status === "cancelled";
  return (
    <div className="mx-auto w-full max-w-[760px] px-6 pb-24 pt-14 sm:pt-20">
      <p className="label text-ink-3">
        <span className="text-eng-gn">GN</span> · GENESIS
      </p>
      <h1 className="mt-4 font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em]">
        {w.status === "waiting_input" ? "GENESIS needs something from you" : stopped ? "Understanding stopped" : "Understanding your idea"}
      </h1>
      <p className="mt-3 text-[15px] leading-6 text-ink-2">
        {w.status === "waiting_input" || stopped ? "Nothing that was done is lost." : "Each step shows its real result as it completes. On the free model plan this takes a few minutes."}
      </p>

      {w.status === "waiting_input" ? (
        <RestateIdea projectId={view.id} message={w.reason} idea={view.idea} />
      ) : (
        <>
          <ol className="mt-12 border-t border-line" aria-live="polite">
            {view.steps.map((s) => (
              <li key={s.id} className="relative grid grid-cols-[24px_1fr] gap-3 border-b border-line py-4 sm:grid-cols-[24px_300px_1fr]">
                <span aria-hidden="true" className="mt-[3px] flex h-[18px] w-[18px] items-center justify-center">
                  {s.state === "done" ? (
                    <svg width="14" height="14" viewBox="0 0 14 14">
                      <path d="M2.5 7.5 L5.5 10.5 L11.5 3.5" fill="none" stroke="var(--color-success)" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  ) : s.state === "active" && !stopped ? (
                    <span className="h-2 w-2 rounded-full bg-cyan" />
                  ) : s.state === "failed" ? (
                    <span className="font-mono text-[13px] leading-none text-error">×</span>
                  ) : (
                    <span className="h-2 w-2 rounded-full border border-ink-3" />
                  )}
                </span>
                <span className={`text-[15px] leading-6 ${s.state === "pending" ? "text-ink-3" : "text-ink"}`}>
                  {s.label}
                  <span className="sr-only">: {s.state === "done" ? "complete" : s.state === "active" ? "in progress" : s.state === "failed" ? "failed" : "waiting"}</span>
                </span>
                <span className="col-start-2 font-mono text-[13px] leading-6 text-ink-2 sm:col-start-auto">{s.result ?? (s.state === "active" && !stopped ? "…" : "")}</span>
                {s.state === "active" && !stopped && (
                  <span aria-hidden="true" className="absolute bottom-[-1px] left-0 h-px w-full overflow-hidden">
                    <span className="block h-px w-1/3 animate-[vision-scan_1.6s_cubic-bezier(0.2,0,0,1)_infinite] bg-cyan/70" />
                  </span>
                )}
              </li>
            ))}
          </ol>
          {stopped && <StageProblem projectId={view.id} status={w.status} reason={w.reason} />}
        </>
      )}
    </div>
  );
}
