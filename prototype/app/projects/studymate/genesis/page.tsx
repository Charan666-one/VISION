"use client";

import Link from "next/link";
import { useState } from "react";
import { AppShell, VisionMark } from "@/components/AppShell";
import { IdeaInput } from "@/components/genesis/IdeaInput";
import { Understanding } from "@/components/genesis/Understanding";
import { Perception, PerceptionIndex } from "@/components/genesis/Perception";
import { PrototypeNotice } from "@/components/primitives";

type Step = "input" | "understanding" | "perception";

export default function GenesisPage() {
  const [step, setStep] = useState<Step>("input");

  if (step === "perception") {
    return (
      <AppShell scenario="GENESIS Stage 3 · before Checkpoint 1" stage={{ done: 0, waiting: true }} sectionNav={<PerceptionIndex />}>
        <Perception />
      </AppShell>
    );
  }

  // Stages 1–2: focus mode. Navigation reduced to the mark and an exit (UX 9).
  return (
    <div className="flex min-h-screen flex-col">
      <PrototypeNotice scenario={step === "input" ? "GENESIS Stage 1 · idea input" : "GENESIS Stage 2 · simulated timing"} />
      <header className="flex h-14 items-center px-6">
        <Link href="/" className="flex items-center gap-2" aria-label="PROJECT VISION home">
          <VisionMark />
          <span className="font-mono text-[12px] tracking-[0.12em]">VISION</span>
        </Link>
        <Link href="/" className="ml-auto text-[13px] text-ink-3 hover:text-ink">
          Exit
        </Link>
      </header>
      <main id="main" className="flex-1">
        {step === "input" ? (
          <IdeaInput onBegin={() => setStep("understanding")} />
        ) : (
          <Understanding onDone={() => setStep("perception")} />
        )}
      </main>
    </div>
  );
}
