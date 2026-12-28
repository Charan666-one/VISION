import Link from "next/link";
import { Hero } from "@/components/landing/Hero";
import { Reveal } from "@/components/landing/Reveal";
import { VisionMark } from "@/components/AppShell";
import { PrototypeNotice, btnPrimary } from "@/components/primitives";

const PROBLEM_STEPS = [
  { word: "Idea", line: "It starts as a sentence: clear to you, vague to everyone else." },
  { word: "Uncertainty", line: "What exactly is in scope? Who is it for? What is assumed?" },
  { word: "Research", line: "Has it been done? What does the evidence say about the approach?" },
  { word: "Design", line: "Which components, which data, which interfaces, in what order?" },
  { word: "Decisions", line: "Which technology, what cost, which risks you can accept." },
];

const SCREENS = [
  {
    n: "01",
    title: "GENESIS: from idea to reconstruction",
    text: "Idea input, real-progress understanding and the interactive perception preview, ending at Checkpoint 1.",
    href: "/projects/studymate/genesis",
  },
  {
    n: "02",
    title: "Project Overview",
    text: "Project DNA, the checkpoint stage line, the 28-section blueprint map and engine activity.",
    href: "/projects/studymate",
  },
  {
    n: "03",
    title: "Architecture workspace",
    text: "Interactive canvas with layers, a table alternative and progressive disclosure in the inspector.",
    href: "/projects/studymate/architecture",
  },
];

export default function Landing() {
  return (
    <>
      <PrototypeNotice />
      <header className="relative z-10">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="PROJECT VISION home">
            <VisionMark size={20} />
            <span className="font-mono text-[12px] tracking-[0.14em] text-ink">PROJECT VISION</span>
          </Link>
          <nav aria-label="Landing" className="ml-auto hidden items-center gap-6 text-[14px] text-ink-2 sm:flex">
            <a href="#problem" className="hover:text-ink">
              The problem
            </a>
            <a href="#screens" className="hover:text-ink">
              Prototype screens
            </a>
          </nav>
        </div>
      </header>

      <main>
        <Hero />

        {/* SECTION 02 — THE PROBLEM */}
        <section id="problem" aria-labelledby="problem-title" className="border-t border-line">
          <div className="mx-auto max-w-[1200px] px-6 py-32 lg:py-40">
            <Reveal>
              <p className="label text-ink-3">02 — The problem</p>
              <h2
                id="problem-title"
                className="mt-6 max-w-[760px] font-display text-[36px] font-medium leading-[42px] tracking-[-0.015em] sm:text-[48px] sm:leading-[54px]"
              >
                Between an idea and a working system lie a hundred decisions.
              </h2>
            </Reveal>

            <ol className="relative mt-20 grid grid-cols-1 gap-10 md:grid-cols-5 md:gap-6">
              <span aria-hidden="true" className="absolute left-0 right-0 top-[7px] hidden h-px bg-line-strong md:block" />
              {PROBLEM_STEPS.map((s, i) => (
                <li key={s.word} className="relative">
                  <Reveal delay={i * 0.12}>
                    <span aria-hidden="true" className="relative block h-[15px] w-[15px] rounded-full border border-ink-3 bg-canvas">
                      {i === PROBLEM_STEPS.length - 1 && <span className="absolute inset-[4px] rounded-full bg-cyan" />}
                    </span>
                    <p className="mt-6 font-mono text-[12px] tracking-[0.06em] text-ink-3">{String(i + 1).padStart(2, "0")}</p>
                    <p className="mt-1 font-display text-[24px] font-medium leading-[30px] text-ink">{s.word}</p>
                    <p className="mt-3 max-w-[220px] text-[15px] leading-6 text-ink-2">{s.line}</p>
                  </Reveal>
                </li>
              ))}
            </ol>

            <Reveal delay={0.2}>
              <p className="mt-24 max-w-[640px] text-[18px] leading-[30px] text-ink-2">
                PROJECT VISION helps you understand and evaluate what you intend to build,{" "}
                <span className="text-ink">before development begins</span>. It researches, validates and
                architects your idea, then hands you a blueprint your team can build from. It never writes the code.
              </p>
            </Reveal>
          </div>
        </section>

        {/* PROTOTYPE INDEX (sections 03–05 of the landing page are specified in UX_DESIGN_SPEC.md §7) */}
        <section id="screens" aria-labelledby="screens-title" className="border-t border-line">
          <div className="mx-auto max-w-[1200px] px-6 py-28">
            <p className="label text-ink-3">In this prototype</p>
            <h2 id="screens-title" className="mt-4 text-[20px] font-semibold leading-7">
              Key screens to review
            </h2>
            <ul className="mt-10 border-t border-line">
              {SCREENS.map((s) => (
                <li key={s.n} className="border-b border-line">
                  <Link
                    href={s.href}
                    className="group grid grid-cols-[48px_1fr_auto] items-baseline gap-4 py-6 transition-colors duration-[80ms] hover:bg-raised/60 sm:px-2"
                  >
                    <span className="font-mono text-[12px] text-ink-3">{s.n}</span>
                    <span>
                      <span className="block text-[16px] font-semibold leading-6 text-ink">{s.title}</span>
                      <span className="mt-1 block text-[14px] leading-[22px] text-ink-2">{s.text}</span>
                    </span>
                    <span className="font-mono text-[12px] text-ink-3 transition-colors group-hover:text-cyan" aria-hidden="true">
                      Open →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-[13px] leading-5 text-ink-3">
              The engine ecosystem, how-it-works and signature-capability sections are specified in{" "}
              <span className="font-mono">docs/UX_DESIGN_SPEC.md</span> §7 and are built after this prototype is approved.
            </p>
          </div>
        </section>

        {/* SECTION 06 — FINAL CTA */}
        <section aria-labelledby="cta-title" className="border-t border-line">
          <div className="mx-auto flex max-w-[1200px] flex-col items-start px-6 py-40">
            <Reveal>
              <h2 id="cta-title" className="max-w-[820px] font-display text-[36px] font-medium leading-[42px] tracking-[-0.015em] sm:text-[52px] sm:leading-[58px]">
                Understand what you are building before you build it.
              </h2>
            </Reveal>
            <Link href="/projects/studymate/genesis" className={`${btnPrimary} mt-12`}>
              Start with an idea
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-4 px-6 py-8 text-[13px] text-ink-3">
          <span className="font-mono tracking-[0.1em]">PROJECT VISION</span>
          <span>Engineering Ideas into Validated Systems.</span>
          <span className="ml-auto">MIT licence · Design prototype</span>
        </div>
      </footer>
    </>
  );
}
