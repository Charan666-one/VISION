import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Understanding } from "@/components/genesis/Understanding";
import { Perception, PerceptionIndex } from "@/components/genesis/Perception";
import { ProjectOverview } from "@/components/overview/ProjectOverview";
import { ResearchIndex, ResearchView } from "@/components/research/ResearchView";
import { Feasibility, FeasibilityIndex } from "@/components/validation/Feasibility";
import { currentUser } from "@/lib/server/db";
import { projectOwner, projectView } from "@/lib/server/views";

export const dynamic = "force-dynamic";

/**
 * One project. The screen follows the real workflow state (Workflow Spec 3): Understanding while
 * GENESIS works, the perception view while Checkpoint 1 waits, the overview after approval.
 */
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string }> }) {
  const { id } = await params;
  const { view: requested } = await searchParams;
  const user = await currentUser();
  if (!/^[0-9a-f-]{36}$/.test(id) || (await projectOwner(id)) !== user.id) notFound();
  const view = await projectView(id);
  if (!view) notFound();

  const w = view.workflow;
  const name = (view.context?.payload.name as string | null) ?? "New project";
  const atCp1 = w.state === "CP1" && w.status === "waiting";
  const atCp2 = w.state === "CP2" && w.status === "waiting";
  const beforeCp1 = w.state === "Intake" || w.state === "Clarify";
  // After Checkpoint 1 the reconstruction stays readable (and editable by you) under Understanding.
  const screen = beforeCp1
    ? "understanding"
    : atCp1 && requested !== "overview"
      ? "perception"
      : requested === "understanding"
        ? "perception"
        : requested === "research" && w.checkpointsDone >= 1
          ? "research"
          : (requested === "feasibility" || (atCp2 && !requested)) && w.checkpointsDone >= 1
            ? "feasibility"
            : "overview";
  const stage = { done: w.checkpointsDone, waiting: w.status === "waiting" };

  return (
    <AppShell
      project={{ id, name, stage, current: screen === "overview" ? "overview" : screen === "research" || screen === "feasibility" ? "research" : "understanding", cp1Waiting: atCp1, cp2Waiting: atCp2 }}
      sectionNav={screen === "perception" ? <PerceptionIndex /> : screen === "research" ? <ResearchIndex /> : screen === "feasibility" ? <FeasibilityIndex /> : undefined}
    >
      <LiveRefresh projectId={id} />
      {screen === "understanding" && <Understanding view={view} />}
      {screen === "perception" && <Perception view={view} decided={!atCp1} />}
      {(screen === "research" || screen === "feasibility") && <AreaTabs projectId={id} current={screen} hasVerdict={!!view.validation.verdict || w.state === "Validate"} />}
      {screen === "research" && <ResearchView view={view} />}
      {screen === "feasibility" && <Feasibility view={view} waiting={atCp2} />}
      {screen === "overview" && <ProjectOverview view={view} />}
    </AppShell>
  );
}

/** The two views of the Research & feasibility area. */
function AreaTabs({ projectId, current, hasVerdict }: { projectId: string; current: "research" | "feasibility"; hasVerdict: boolean }) {
  const tab = (key: "feasibility" | "research", label: string, enabled: boolean) =>
    enabled ? (
      <a
        href={`/projects/${projectId}?view=${key}`}
        aria-current={current === key ? "page" : undefined}
        className={`border-b-2 px-1 pb-2 text-[14px] ${current === key ? "border-cyan text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
      >
        {label}
      </a>
    ) : (
      <span className="border-b-2 border-transparent px-1 pb-2 text-[14px] text-ink-3" title="Available once VERITAS has validated the research">
        {label}
      </span>
    );
  return (
    <nav aria-label="Research and feasibility" className="mx-auto flex w-full max-w-[960px] shrink-0 gap-6 border-b border-line px-6 pt-5">
      {tab("feasibility", "Feasibility · Checkpoint 2", hasVerdict)}
      {tab("research", "Research evidence", true)}
    </nav>
  );
}

