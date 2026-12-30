import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Understanding } from "@/components/genesis/Understanding";
import { Perception, PerceptionIndex } from "@/components/genesis/Perception";
import { ProjectOverview } from "@/components/overview/ProjectOverview";
import { ResearchIndex, ResearchView } from "@/components/research/ResearchView";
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
          : "overview";
  const stage = { done: w.checkpointsDone, waiting: w.status === "waiting" };

  return (
    <AppShell
      project={{ id, name, stage, current: screen === "overview" ? "overview" : screen === "research" ? "research" : "understanding", cp1Waiting: atCp1 }}
      sectionNav={screen === "perception" ? <PerceptionIndex /> : screen === "research" ? <ResearchIndex /> : undefined}
    >
      <LiveRefresh projectId={id} />
      {screen === "understanding" && <Understanding view={view} />}
      {screen === "perception" && <Perception view={view} decided={!atCp1} />}
      {screen === "research" && <ResearchView view={view} />}
      {screen === "overview" && <ProjectOverview view={view} />}
    </AppShell>
  );
}
