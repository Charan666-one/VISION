import Link from "next/link";
import { StageLine, VisionMark } from "./primitives";

type Area = { label: string; href?: string };

/**
 * The application shell (UX spec 8.1): top bar with the project and its stage line, left
 * navigation, and the decision bar while a checkpoint waits. Areas whose engines are not
 * built yet are listed muted and not clickable, so the structure is honest (brief rule 11).
 */
export function AppShell({
  children,
  project,
  sectionNav,
  decision,
}: {
  children: React.ReactNode;
  project?: { id: string; name: string; stage: { done: number; waiting: boolean }; current: "overview" | "understanding" | "research" | "architecture" | "evolution" | "plan" | "blueprint" | "exports"; cp1Waiting: boolean; cp2Waiting?: boolean; cp3Waiting?: boolean; cp4Waiting?: boolean; designed?: boolean; evolving?: boolean; finalizing?: boolean; rendered?: boolean };
  sectionNav?: React.ReactNode;
  decision?: React.ReactNode;
}) {
  const areas: (Area & { key: string })[] = project
    ? [
        { key: "overview", label: "Project Overview", href: `/projects/${project.id}?view=overview` },
        { key: "understanding", label: "Understanding", href: project.cp1Waiting ? `/projects/${project.id}` : `/projects/${project.id}?view=understanding` },
        { key: "research", label: "Research & feasibility", href: project.stage.done >= 1 ? `/projects/${project.id}?view=${project.cp2Waiting ? "feasibility" : "research"}` : undefined },
        { key: "architecture", label: "Architecture", href: project.designed ? `/projects/${project.id}?view=${project.cp3Waiting ? "decisions" : "architecture"}` : undefined },
        { key: "analysis", label: "Analysis" },
        { key: "evolution", label: "Evolution", href: project.evolving ? `/projects/${project.id}?view=improvements` : undefined },
        { key: "plan", label: "Roadmap & tests", href: project.finalizing ? `/projects/${project.id}?view=plan` : undefined },
        { key: "blueprint", label: "Blueprint", href: project.rendered ? `/projects/${project.id}?view=blueprint` : undefined },
        { key: "exports", label: "Exports & sharing", href: project.rendered ? `/projects/${project.id}?view=exports` : undefined },
      ]
    : [];

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-[6px] focus:bg-elevated focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="flex h-12 shrink-0 items-center gap-4 border-b border-line px-4">
        <Link href="/projects" className="flex items-center gap-2" aria-label="PROJECT VISION, my projects">
          <VisionMark />
          <span className="font-mono text-[12px] tracking-[0.12em] text-ink">VISION</span>
        </Link>
        {project && (
          <>
            <span className="h-4 w-px bg-line-strong" aria-hidden="true" />
            <span className="truncate text-[14px] text-ink">{project.name}</span>
            <div className="ml-4 hidden md:block">
              <StageLine done={project.stage.done} waiting={project.stage.waiting} compact />
            </div>
          </>
        )}
        <span className="ml-auto flex h-7 items-center gap-2 rounded-full border border-line-strong px-2.5 text-[12px] text-ink-3" title="One built-in local user until accounts arrive (D20)">
          Local developer
        </span>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav aria-label="Main" className="hidden w-[248px] shrink-0 flex-col gap-6 overflow-y-auto border-r border-line px-3 py-4 md:flex">
          <div className="flex flex-col gap-0.5">
            <NavLink item={{ label: "My Projects", href: "/projects" }} active={!project} />
          </div>
          {project && (
            <div className="flex flex-col gap-0.5">
              <span className="label truncate px-2.5 pb-2 text-ink-3">{project.name}</span>
              {areas.map((a) => (
                <div key={a.key}>
                  <NavLink item={a} active={a.key === project.current} />
                  {a.key === project.current && sectionNav && <div className="mb-2 ml-3 mt-1 border-l border-line pl-2">{sectionNav}</div>}
                </div>
              ))}
              <p className="mt-3 px-2.5 text-[11px] leading-4 text-ink-3/80">Muted areas open when their stage is reached or their engine is built.</p>
            </div>
          )}
        </nav>
        <main id="main" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          {children}
        </main>
      </div>
      {decision}
    </div>
  );
}

function NavLink({ item, active }: { item: Area; active: boolean }) {
  const base = "flex h-8 items-center rounded-[6px] px-2.5 text-[14px] leading-5 transition-colors duration-[80ms]";
  if (!item.href) {
    return (
      <span className={`${base} cursor-default text-ink-3/70`} aria-disabled="true" title="Opens when its engine is built">
        {item.label}
        <span className="sr-only"> (not available yet)</span>
      </span>
    );
  }
  return (
    <Link href={item.href} aria-current={active ? "page" : undefined} className={`${base} ${active ? "bg-elevated text-ink" : "text-ink-2 hover:bg-elevated/60 hover:text-ink"}`}>
      {active && <span className="mr-2 h-3.5 w-px bg-cyan" aria-hidden="true" />}
      {item.label}
    </Link>
  );
}
