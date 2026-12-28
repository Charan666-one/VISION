"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PROJECT } from "@/lib/example";
import { PrototypeNotice, StageLine } from "./primitives";

const BASE = "/projects/studymate";

type NavItem = { label: string; href?: string; note?: string };

const GLOBAL_TOP: NavItem[] = [{ label: "Overview" }, { label: "My Projects" }];
const PROJECT_AREAS: NavItem[] = [
  { label: "Project Overview", href: BASE },
  { label: "Understanding", href: `${BASE}/genesis` },
  { label: "Research" },
  { label: "Architecture", href: `${BASE}/architecture` },
  { label: "Analysis" },
  { label: "Evolution" },
  { label: "Blueprint" },
  { label: "Exports & sharing" },
];

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  const base = "flex h-8 items-center rounded-[6px] px-2.5 text-[14px] leading-5 transition-colors duration-[80ms]";
  if (!item.href) {
    // Not part of this prototype: shown for structure, muted and not clickable (brief rule 11).
    return (
      <span className={`${base} cursor-default text-ink-3/70`} aria-disabled="true" title="Not part of this prototype">
        {item.label}
        <span className="sr-only"> (not part of this prototype)</span>
      </span>
    );
  }
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`${base} ${active ? "bg-elevated text-ink" : "text-ink-2 hover:bg-elevated/60 hover:text-ink"}`}
    >
      {active && <span className="mr-2 h-3.5 w-px bg-cyan" aria-hidden="true" />}
      {item.label}
    </Link>
  );
}

export function AppShell({
  children,
  scenario,
  stage,
  decision,
  sectionNav,
}: {
  children: React.ReactNode;
  scenario: string;
  stage: { done: number; waiting: boolean };
  decision?: { text: string; href: string; action: string };
  /** Sections of the current screen, nested under its navigation item (one left region, UX 8.1). */
  sectionNav?: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <PrototypeNotice scenario={scenario} />

      {/* Top bar */}
      <header className="flex h-12 shrink-0 items-center gap-4 border-b border-line px-4">
        <Link href="/" className="flex items-center gap-2" aria-label="PROJECT VISION home">
          <VisionMark />
          <span className="font-mono text-[12px] tracking-[0.12em] text-ink">VISION</span>
        </Link>
        <span className="h-4 w-px bg-line-strong" aria-hidden="true" />
        <span className="truncate text-[14px] text-ink">{PROJECT.name}</span>
        <div className="ml-4 hidden md:block">
          <StageLine done={stage.done} waiting={stage.waiting} compact />
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span
            className="hidden h-7 items-center gap-2 rounded-[6px] border border-line-strong px-2.5 text-[13px] text-ink-3 lg:flex"
            title="Command palette (not part of this prototype)"
          >
            Jump to an entity or screen
            <kbd className="font-mono text-[11px] text-ink-3">⌘K</kbd>
          </span>
          <span
            className="flex h-7 w-7 items-center justify-center rounded-full border border-line-strong font-mono text-[11px] text-ink-2"
            aria-label="Account"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <circle cx="6" cy="4" r="2.25" fill="none" stroke="currentColor" strokeWidth="1" />
              <path d="M1.75 11 C2.5 8.25 9.5 8.25 10.25 11" fill="none" stroke="currentColor" strokeWidth="1" />
            </svg>
          </span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Left navigation */}
        <nav aria-label="Main" className="hidden w-[248px] shrink-0 flex-col gap-6 overflow-y-auto border-r border-line px-3 py-4 md:flex">
          <div className="flex flex-col gap-0.5">
            {GLOBAL_TOP.map((i) => (
              <NavLink key={i.label} item={i} active={false} />
            ))}
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="label px-2.5 pb-2 text-ink-3">{PROJECT.name}</span>
            {PROJECT_AREAS.map((i) => (
              <div key={i.label}>
                <NavLink item={i} active={i.href === pathname} />
                {i.href === pathname && sectionNav && <div className="mb-2 ml-3 mt-1 border-l border-line pl-2">{sectionNav}</div>}
              </div>
            ))}
          </div>
          <div className="mt-auto flex flex-col gap-2">
            <NavLink item={{ label: "Settings" }} active={false} />
            <p className="px-2.5 text-[11px] leading-4 text-ink-3/70">Muted areas are not part of this prototype.</p>
          </div>
        </nav>

        <main id="main" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          {children}
        </main>
      </div>

      {/* Decision bar: only while a checkpoint is waiting (UX 8.1) */}
      {decision && (
        <div className="z-20 flex shrink-0 items-center gap-4 border-t border-line-strong bg-elevated px-4 py-2.5" role="status">
          <span className="h-2 w-2 rounded-full bg-cyan" aria-hidden="true" />
          <span className="text-[14px] text-ink">{decision.text}</span>
          <Link
            href={decision.href}
            className="ml-auto inline-flex h-8 items-center rounded-[6px] bg-cyan px-3.5 text-[13px] font-medium text-canvas hover:brightness-110"
          >
            {decision.action}
          </Link>
        </div>
      )}
    </div>
  );
}

export function VisionMark({ size = 18 }: { size?: number }) {
  // Mark: an idea point resolving into a structured frame (construction lines).
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true">
      <rect x="1.5" y="1.5" width="15" height="15" rx="1" fill="none" stroke="var(--color-ink-2)" strokeWidth="1" />
      <path d="M1.5 9 H16.5 M9 1.5 V16.5" stroke="var(--color-line-strong)" strokeWidth="1" />
      <circle cx="9" cy="9" r="2.25" fill="var(--color-cyan)" />
    </svg>
  );
}
