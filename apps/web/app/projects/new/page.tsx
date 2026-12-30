import Link from "next/link";
import { IdeaForm } from "@/components/genesis/IdeaForm";
import { VisionMark } from "@/components/primitives";

export const dynamic = "force-dynamic";

/** GENESIS Stage 1 (UX spec 9): a single centred column and nothing else on screen. */
export default function NewProjectPage() {
  return (
    <div className="min-h-screen">
      <header className="flex h-12 items-center justify-between px-4">
        <Link href="/projects" className="flex items-center gap-2" aria-label="PROJECT VISION, my projects">
          <VisionMark />
          <span className="font-mono text-[12px] tracking-[0.12em] text-ink">VISION</span>
        </Link>
        <Link href="/projects" className="text-[13px] text-ink-3 hover:text-ink">
          Exit
        </Link>
      </header>
      <IdeaForm />
    </div>
  );
}
