import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { StageLine, StatusLabel, btnPrimary } from "@/components/primitives";
import { currentUser } from "@/lib/server/db";
import { listProjects } from "@/lib/server/views";
import { stageText } from "@/lib/stage";

export const dynamic = "force-dynamic";

/** My Projects (UX spec 8.3): a ruled table and one New project button. */
export default async function ProjectsPage() {
  const user = await currentUser();
  const projects = await listProjects(user.id);
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1040px] px-6 pb-24 pt-10">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="label text-ink-3">My Projects</p>
            <h1 className="mt-2 font-display text-[28px] font-medium leading-[34px] tracking-[-0.01em]">
              {projects.length ? "Your engineering blueprints" : "Start with an idea"}
            </h1>
          </div>
          <Link href="/projects/new" className={btnPrimary}>
            New project
          </Link>
        </div>

        {projects.length === 0 ? (
          <div className="mt-12 max-w-[560px] border-t border-line pt-6">
            <p className="text-[15px] leading-6 text-ink-2">
              VISION turns an idea into a researched, validated engineering blueprint before anything is built. Describe what you want to make, and
              GENESIS reconstructs it for you to review at the first checkpoint.
            </p>
          </div>
        ) : (
          <table className="mt-10 w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line-strong">
                <th scope="col" className="label py-2 pr-4 font-medium text-ink-3">Project</th>
                <th scope="col" className="label py-2 pr-4 font-medium text-ink-3">Checkpoints</th>
                <th scope="col" className="label py-2 pr-4 font-medium text-ink-3">Status</th>
                <th scope="col" className="label py-2 font-medium text-ink-3">Last change</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => {
                const s = stageText(p.state, p.status);
                return (
                  <tr key={p.id} className="border-b border-line">
                    <td className="py-3 pr-4">
                      <Link href={`/projects/${p.id}`} className="text-[15px] text-ink underline-offset-4 hover:underline">
                        {p.name ?? p.title}
                      </Link>
                      {p.name && <span className="mt-0.5 block max-w-[420px] truncate text-[13px] text-ink-3">{p.title}</span>}
                    </td>
                    <td className="py-3 pr-4">
                      <StageLine done={p.checkpointsDone} waiting={p.status === "waiting"} compact />
                    </td>
                    <td className="py-3 pr-4">
                      <StatusLabel tone={s.tone}>{s.label}</StatusLabel>
                    </td>
                    <td className="py-3 font-mono text-[12px] text-ink-3 tabular">
                      <time dateTime={p.updatedAt}>{new Date(p.updatedAt).toISOString().slice(0, 16).replace("T", " ")} UTC</time>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </AppShell>
  );
}
