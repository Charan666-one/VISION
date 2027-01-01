import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Understanding } from "@/components/genesis/Understanding";
import { Perception, PerceptionIndex } from "@/components/genesis/Perception";
import { ProjectOverview } from "@/components/overview/ProjectOverview";
import { ResearchIndex, ResearchView } from "@/components/research/ResearchView";
import { Feasibility, FeasibilityIndex } from "@/components/validation/Feasibility";
import { ARCHITECTURE_INDEX, ArchitectureDesign, AreaIndex, DECISIONS_INDEX, KeyDecisions } from "@/components/architecture/Architecture";
import { EVOLVE_INDEX, Evolution } from "@/components/evolve/Evolution";
import { PLAN_INDEX, Plan } from "@/components/finalize/Plan";
import { Blueprint, BlueprintIndex } from "@/components/blueprint/Blueprint";
import { Exports } from "@/components/blueprint/Exports";
import { currentUser } from "@/lib/server/db";
import { blueprintDocument, projectOwner, projectView } from "@/lib/server/views";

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
  const atCp3 = w.state === "CP3" && w.status === "waiting";
  const atCp4 = w.state === "CP4" && w.status === "waiting";
  const designed = w.checkpointsDone >= 2;
  const evolving = w.checkpointsDone >= 3;
  const finalizing = w.checkpointsDone >= 4;
  const rendered = view.blueprint.render !== null;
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
            : (requested === "decisions" || (atCp3 && !requested)) && designed
              ? "decisions"
              : (requested === "blueprint" || (w.state === "Ready" && !requested)) && rendered
                ? "blueprint"
                : requested === "exports" && rendered
                ? "exports"
              : (requested === "plan" || (w.state === "Finalize" && !requested)) && finalizing
                ? "plan"
                : (requested === "improvements" || (atCp4 && !requested)) && evolving
                ? "improvements"
                : requested === "architecture" && designed
                  ? "architecture"
                  : "overview";
  const stage = { done: w.checkpointsDone, waiting: w.status === "waiting" };
  const doc = screen === "blueprint" ? await blueprintDocument(id) : null;

  return (
    <AppShell
      project={{ id, name, stage, current: screen === "overview" ? "overview" : screen === "research" || screen === "feasibility" ? "research" : screen === "decisions" || screen === "architecture" ? "architecture" : screen === "improvements" ? "evolution" : screen === "plan" ? "plan" : screen === "blueprint" ? "blueprint" : screen === "exports" ? "exports" : "understanding", cp1Waiting: atCp1, cp2Waiting: atCp2, cp3Waiting: atCp3, cp4Waiting: atCp4, designed, evolving, finalizing, rendered }}
      sectionNav={
        screen === "perception" ? <PerceptionIndex /> : screen === "research" ? <ResearchIndex /> : screen === "feasibility" ? <FeasibilityIndex />
          : screen === "decisions" ? <AreaIndex entries={DECISIONS_INDEX} /> : screen === "architecture" ? <AreaIndex entries={ARCHITECTURE_INDEX} /> : screen === "improvements" ? <AreaIndex entries={EVOLVE_INDEX} /> : screen === "plan" ? <AreaIndex entries={PLAN_INDEX} /> : screen === "blueprint" && doc ? <BlueprintIndex doc={doc} /> : undefined
      }
    >
      <LiveRefresh projectId={id} />
      {screen === "understanding" && <Understanding view={view} />}
      {screen === "perception" && <Perception view={view} decided={!atCp1} />}
      {(screen === "research" || screen === "feasibility") && <AreaTabs projectId={id} current={screen} hasVerdict={!!view.validation.verdict || w.state === "Validate"} />}
      {screen === "research" && <ResearchView view={view} />}
      {screen === "feasibility" && <Feasibility view={view} waiting={atCp2} />}
      {(screen === "decisions" || screen === "architecture") && <ArchitectureTabs projectId={id} current={screen} />}
      {screen === "decisions" && <KeyDecisions view={view} waiting={atCp3} />}
      {screen === "architecture" && <ArchitectureDesign view={view} />}
      {screen === "improvements" && <Evolution view={view} waiting={atCp4} />}
      {screen === "plan" && <Plan view={view} />}
      {screen === "blueprint" && doc && <Blueprint doc={doc} exportsHref={`/projects/${id}?view=exports`} />}
      {screen === "exports" && <Exports projectId={id} status={view.blueprint} />}
      {screen === "overview" && <ProjectOverview view={view} />}
    </AppShell>
  );
}

/** The two views of the Architecture area. */
function ArchitectureTabs({ projectId, current }: { projectId: string; current: "decisions" | "architecture" }) {
  const tab = (key: "decisions" | "architecture", label: string) => (
    <a
      href={`/projects/${projectId}?view=${key}`}
      aria-current={current === key ? "page" : undefined}
      className={`border-b-2 px-1 pb-2 text-[14px] ${current === key ? "border-cyan text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
    >
      {label}
    </a>
  );
  return (
    <nav aria-label="Architecture" className="mx-auto flex w-full max-w-[960px] shrink-0 gap-6 border-b border-line px-6 pt-5">
      {tab("decisions", "Key decisions · Checkpoint 3")}
      {tab("architecture", "Architecture")}
    </nav>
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

