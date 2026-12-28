"use client";

import { MotionConfig, motion } from "motion/react";
import { PROBLEM, PROJECT } from "@/lib/example";

/** Project DNA strip: the approved identity (GENESIS Stage 4). Arrives with a 320 ms settle. */
export function ProjectDNA({ arriving, counts }: { arriving: boolean; counts: { label: string; value: number }[] }) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.section
        aria-label="Project DNA"
        initial={arriving ? { opacity: 0, y: 24 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.2, 0, 0, 1] }}
        className="grid grid-cols-1 gap-6 border-y border-line py-6 lg:grid-cols-[1fr_auto]"
      >
        <div>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
            <h1 className="font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em]">{PROJECT.name}</h1>
            <span className="font-mono text-[12px] text-ink-3">CTX-001 · Project DNA</span>
          </div>
          <p className="mt-2 max-w-[680px] text-[16px] leading-[26px] text-ink-2">{PROBLEM.detail}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {PROJECT.classification.map((c) => (
              <span key={c} className="rounded-[2px] border border-line-strong px-2 py-0.5 font-mono text-[12px] text-ink-2">
                {c}
              </span>
            ))}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-6 self-end sm:grid-cols-4 lg:gap-8">
          {counts.map((c) => (
            <div key={c.label}>
              <dt className="label text-ink-3">{c.label}</dt>
              <dd className="mt-1 font-mono text-[24px] leading-8 text-ink tabular">{c.value}</dd>
            </div>
          ))}
        </dl>
      </motion.section>
    </MotionConfig>
  );
}
