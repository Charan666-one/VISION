"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { ProvenanceMark, btnPrimary, btnSecondary } from "../primitives";
import type { Provenance } from "@/lib/example";

/*
  Hero: an idea becomes a structured system (UX spec 7, 11.2).
  Four states driven by scroll POSITION, not time, so content is never delayed:
    0 Idea  ->  1 Understanding (phrases)  ->  2 Entities (nodes)  ->  3 System (connections)
  Reduced motion: final state shown statically; the step control switches states.
*/

const STEPS = ["Idea", "Understanding", "Entities", "System"];

type Phrase = { text: string; key?: string };
const SENTENCE: Phrase[] = [
  { text: "An app where I " },
  { text: "upload my lecture notes", key: "SIN-001" },
  { text: ", and it " },
  { text: "quizzes me", key: "PRC-002" },
  { text: " " },
  { text: "before exams", key: "SIN-002" },
  { text: " and " },
  { text: "plans my revision", key: "PRC-003" },
  { text: "." },
];

type HeroNode = { key: string; label: string; x: number; y: number; prov: Provenance; delay: number };
const W = 170;
const H = 50;
const COLS = [0, 225, 450];
const NODES: HeroNode[] = [
  { key: "SIN-001", label: "Lecture notes", x: COLS[0], y: 36, prov: "user", delay: 0 },
  { key: "SIN-002", label: "Exam dates", x: COLS[0], y: 246, prov: "user", delay: 60 },
  { key: "PRC-001", label: "Extract topics", x: COLS[1], y: 36, prov: "inferred", delay: 140 },
  { key: "PRC-002", label: "Generate quizzes", x: COLS[1], y: 141, prov: "user", delay: 200 },
  { key: "PRC-003", label: "Plan revision", x: COLS[1], y: 246, prov: "user", delay: 260 },
  { key: "SOUT-001", label: "Practice quizzes", x: COLS[2], y: 141, prov: "inferred", delay: 340 },
  { key: "SOUT-002", label: "Revision plan", x: COLS[2], y: 246, prov: "inferred", delay: 400 },
];
const byKey = Object.fromEntries(NODES.map((n) => [n.key, n]));
const EDGES: [string, string][] = [
  ["SIN-001", "PRC-001"],
  ["PRC-001", "PRC-002"],
  ["PRC-002", "SOUT-001"],
  ["PRC-002", "PRC-003"],
  ["SIN-002", "PRC-003"],
  ["PRC-003", "SOUT-002"],
];

function edgePath(a: HeroNode, b: HeroNode) {
  if (a.y === b.y) return `M${a.x + W} ${a.y + H / 2} H${b.x}`;
  return `M${a.x + W / 2} ${a.y + H} V${b.y}`;
}

const NARRATIVE = "cubic-bezier(0.16, 1, 0.3, 1)";

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const [scrollStage, setScrollStage] = useState(0);
  const [manualStage, setManualStage] = useState(3);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    setScrollStage(v < 0.18 ? 0 : v < 0.42 ? 1 : v < 0.68 ? 2 : 3);
  });

  // Pin the sequence only on wide screens: on phones the composition is taller than the viewport.
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const pinned = wide && !reduce;
  const stage = pinned ? scrollStage : manualStage;

  function goTo(i: number) {
    if (!pinned) {
      setManualStage(i);
      return;
    }
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const travel = el.offsetHeight - window.innerHeight;
    const targets = [0.05, 0.3, 0.55, 0.85];
    window.scrollTo({ top: top + travel * targets[i] });
  }

  const t = (ms = 600, delay = 0) => ({
    transition: reduce ? "none" : `all ${ms}ms ${NARRATIVE} ${delay}ms`,
  });

  return (
    <section ref={ref} aria-label="Introduction" className={pinned ? "relative h-[250vh]" : "relative"}>
      <div className={pinned ? "sticky top-0 flex h-screen items-center" : ""}>
        <div className="mx-auto grid w-full max-w-[1200px] grid-cols-1 gap-12 px-6 py-24 lg:grid-cols-12 lg:gap-6 lg:py-0">
          {/* Copy */}
          <div className="flex flex-col justify-center lg:col-span-5">
            <p className="label mb-6 text-ink-3">PROJECT VISION</p>
            <h1 className="font-display text-[44px] font-medium leading-[48px] tracking-[-0.02em] text-ink sm:text-[60px] sm:leading-[64px] xl:text-[72px] xl:leading-[76px]">
              Ideas deserve engineering clarity.
            </h1>
            <p className="mt-6 max-w-[440px] text-[18px] leading-[30px] text-ink-2">
              Transform raw project ideas into researched, validated and technically structured engineering blueprints.
            </p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link href="/projects/studymate/genesis" className={btnPrimary}>
                Explore PROJECT VISION
              </Link>
              <a href="#problem" className={btnSecondary}>
                Discover the system
              </a>
            </div>
          </div>

          {/* Composition */}
          <div className="relative lg:col-span-7 lg:pl-8">
            {/* The faint radial falloff: the single gradient in the product (UX 3.1) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-16 -z-10"
              style={{ background: "radial-gradient(closest-side, rgba(98,217,245,0.06), transparent)" }}
            />

            <p className="label mb-3 text-ink-3">An idea, as a student wrote it</p>
            <p className="max-w-[560px] text-[18px] leading-[38px] text-ink-2 sm:text-[20px]">
              “
              {SENTENCE.map((p, i) =>
                p.key ? (
                  <span key={i} className="relative inline-block whitespace-nowrap">
                    <span
                      className="border-b"
                      style={{
                        ...t(500),
                        color: stage >= 1 ? "var(--color-ink)" : undefined,
                        borderColor: stage >= 1 ? "var(--color-cyan)" : "transparent",
                      }}
                    >
                      {p.text}
                    </span>
                    {/* Key sits above the phrase, outside the text flow, so the sentence never reflows */}
                    <span
                      aria-hidden={stage < 2}
                      className="pointer-events-none absolute -top-0.5 right-0 font-mono text-[10px] leading-none tracking-[0.04em] text-cyan"
                      style={{ ...t(400, 120), opacity: stage >= 2 ? 1 : 0 }}
                    >
                      {p.key}
                    </span>
                  </span>
                ) : (
                  <span key={i}>{p.text}</span>
                ),
              )}
              ”
            </p>

            <figure className="mt-10" aria-label="The idea reconstructed as inputs, processing steps and outputs">
              <svg viewBox="-12 -8 644 320" className="h-auto w-full max-w-[640px] overflow-visible" role="img">
                <title>Inputs, processing steps and outputs reconstructed from the idea</title>
                {/* Column labels */}
                {["INPUTS", "PROCESSING", "OUTPUTS"].map((l, i) => (
                  <text
                    key={l}
                    x={COLS[i]}
                    y={14}
                    className="fill-ink-3 font-mono"
                    fontSize="11"
                    letterSpacing="0.66"
                    style={{ ...t(500), opacity: stage >= 2 ? 1 : 0 }}
                  >
                    {l}
                  </text>
                ))}

                {/* System frame (stage 3) */}
                <rect
                  x={-12}
                  y={-8}
                  width={644}
                  height={320}
                  rx={2}
                  fill="none"
                  stroke="var(--color-line-strong)"
                  strokeDasharray="3 4"
                  style={{ ...t(700, 300), opacity: stage >= 3 ? 1 : 0 }}
                />

                {/* Edges: drawn along their paths at stage 3 */}
                {EDGES.map(([a, b], i) => (
                  <path
                    key={a + b}
                    d={edgePath(byKey[a], byKey[b])}
                    pathLength={1}
                    fill="none"
                    stroke="var(--color-ink-3)"
                    strokeWidth={1}
                    strokeDasharray="1"
                    style={{
                      transition: reduce ? "none" : `stroke-dashoffset 700ms ${NARRATIVE} ${i * 90}ms`,
                      strokeDashoffset: stage >= 3 ? 0 : 1,
                    }}
                  />
                ))}

                {/* Nodes */}
                {NODES.map((n) => (
                  <g
                    key={n.key}
                    style={{
                      ...t(600, n.delay),
                      opacity: stage >= 2 ? 1 : 0,
                      transform: stage >= 2 ? "translateY(0)" : "translateY(10px)",
                    }}
                  >
                    <rect
                      x={n.x}
                      y={n.y}
                      width={W}
                      height={H}
                      rx={2}
                      fill="var(--color-raised)"
                      stroke={n.prov === "inferred" ? "rgba(145,133,245,0.45)" : "var(--color-line-strong)"}
                    />
                    <text x={n.x + 12} y={n.y + 20} className="fill-ink-3 font-mono" fontSize="10.5" letterSpacing="0.4">
                      {n.key}
                    </text>
                    <text x={n.x + 12} y={n.y + 38} className="fill-ink" fontSize="14">
                      {n.label}
                    </text>
                    {n.prov === "inferred" ? (
                      <circle cx={n.x + W - 14} cy={n.y + 16} r={3.75} fill="none" stroke="var(--color-violet)" strokeWidth={1.5} />
                    ) : (
                      <circle cx={n.x + W - 14} cy={n.y + 16} r={4} fill="var(--color-ink)" />
                    )}
                  </g>
                ))}
              </svg>
              <figcaption className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ink-3" style={{ ...t(500), opacity: stage >= 2 ? 1 : 0 }}>
                <ProvenanceMark kind="user" withLabel />
                <ProvenanceMark kind="inferred" withLabel />
                <span className="font-mono text-[12px]">Every element shows where it came from.</span>
              </figcaption>
            </figure>

            {/* Step control: progress through the transformation */}
            <ol className="mt-8 flex flex-wrap gap-x-5 gap-y-2" aria-label="Transformation steps">
              {STEPS.map((s, i) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => goTo(i)}
                    aria-current={stage === i ? "step" : undefined}
                    className={`flex items-center gap-2 font-mono text-[12px] tracking-[0.04em] transition-colors duration-[140ms] ${
                      stage === i ? "text-ink" : "text-ink-3 hover:text-ink-2"
                    }`}
                  >
                    <span className={`h-px w-5 ${stage >= i ? "bg-cyan" : "bg-line-strong"}`} aria-hidden="true" />
                    {String(i + 1).padStart(2, "0")} {s}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
