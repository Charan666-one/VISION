import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { BlueprintMap } from "@/components/overview/BlueprintMap";
import { ProjectDNA } from "@/components/overview/ProjectDNA";
import { EngineTag, StageLine, btnPrimary } from "@/components/primitives";
import { SECTIONS, type EngineCode, type SectionState } from "@/lib/example";

type Status = "DONE" | "RUNNING" | "QUEUED" | "WAITING FOR YOU" | "NOT STARTED";
type Activity = { code: EngineCode; status: Status; step: string };

const AFTER_CP1: Activity[] = [
  { code: "GN", status: "DONE", step: "Reconstruction approved at Checkpoint 1" },
  { code: "OR", status: "RUNNING", step: "Searching open-source projects · 2 of 3 categories searched" },
  { code: "CG", status: "RUNNING", step: "Explaining retrieval-augmented generation at intermediate level" },
  { code: "VR", status: "QUEUED", step: "Starts when research and concepts are complete" },
  { code: "AT", status: "NOT STARTED", step: "After the feasibility verdict (Checkpoint 2)" },
];

const AT_CP3: Activity[] = [
  { code: "GN", status: "DONE", step: "Reconstruction approved · 9 requirements" },
  { code: "OR", status: "DONE", step: "31 sources · 3 of 3 categories · research as of 2027-01-12" },
  { code: "VR", status: "DONE", step: "Verdict: proceed with changes · 2 scope changes accepted" },
  { code: "AT", status: "WAITING FOR YOU", step: "3 key decisions recommended · Checkpoint 3" },
  { code: "NX", status: "DONE", step: "8 dependencies and data flows · no cycles" },
  { code: "QT", status: "DONE", step: "Effort 310–520 h · likely 400 h across 3 people" },
  { code: "EV", status: "NOT STARTED", step: "After Checkpoint 3" },
];

const STATUS_CLS: Record<Status, string> = {
  DONE: "text-ink-2",
  RUNNING: "text-ink",
  QUEUED: "text-ink-3",
  "WAITING FOR YOU": "text-cyan",
  "NOT STARTED": "text-ink-3",
};

export default async function ProjectOverview({ searchParams }: { searchParams: Promise<{ moment?: string }> }) {
  const { moment } = await searchParams;
  const afterCp1 = moment === "after-cp1";

  const activity = afterCp1 ? AFTER_CP1 : AT_CP3;
  const sections = afterCp1
    ? SECTIONS.map((s) => ({ ...s, state: (s.n <= 6 ? "filled" : s.n === 11 ? "shallow" : "pending") as SectionState }))
    : SECTIONS;
  const counts = afterCp1
    ? [
        { label: "Users", value: 2 },
        { label: "Features", value: 4 },
        { label: "Requirements", value: 9 },
        { label: "Assumptions", value: 3 },
      ]
    : [
        { label: "Requirements", value: 9 },
        { label: "Components", value: 7 },
        { label: "Sources", value: 31 },
        { label: "Open risks", value: 5 },
      ];

  return (
    <AppShell
      scenario={afterCp1 ? "GENESIS Stage 4 · just after Checkpoint 1" : "later · Checkpoint 3 waiting"}
      stage={afterCp1 ? { done: 1, waiting: false } : { done: 2, waiting: true }}
      decision={
        afterCp1
          ? undefined
          : { text: "Checkpoint 3 · Key decisions are ready: 3 recommendations to review", href: "/projects/studymate/architecture", action: "Review decisions" }
      }
    >
      <div className="mx-auto w-full max-w-[1100px] px-6 pb-24 pt-8">
        <ProjectDNA arriving={afterCp1} counts={counts} />

        <div className="mt-8 hidden sm:block">
          <StageLine done={afterCp1 ? 1 : 2} waiting={!afterCp1} />
        </div>
        <div className="mt-8 flex items-center gap-3 sm:hidden">
          <StageLine done={afterCp1 ? 1 : 2} waiting={!afterCp1} compact />
          <span className="text-[13px] text-ink-2">{afterCp1 ? "Research in progress" : "Checkpoint 3 · Key decisions"}</span>
        </div>

        {/* Next */}
        <section aria-labelledby="next-h" className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_380px]">
          <div>
            <h2 id="next-h" className="text-[16px] font-semibold leading-6">
              {afterCp1 ? "What happens next" : "Needs you"}
            </h2>
            {afterCp1 ? (
              <p className="mt-3 max-w-[560px] text-[15px] leading-6 text-ink-2">
                Nothing needs you right now. ORACLE is researching existing solutions while COGNITO maps the knowledge your
                team needs. VERITAS then forms the feasibility verdict, and you decide at Checkpoint 2.
              </p>
            ) : (
              <div className="mt-3 max-w-[560px]">
                <p className="text-[15px] leading-6 text-ink-2">
                  ATLAS has recommended the architecture style and two technology choices. Accept the recommendations or
                  choose another option for each.
                </p>
                <Link href="/projects/studymate/architecture" className={`${btnPrimary} mt-5`}>
                  Open the architecture
                </Link>
              </div>
            )}
          </div>

          {/* Engine activity: real step text, never percentages */}
          <div>
            <h2 className="label text-ink-3">Engine activity</h2>
            <ul className="mt-3 border-t border-line" aria-live="polite">
              {activity.map((a) => (
                <li key={a.code} className="border-b border-line py-3">
                  <div className="flex items-center justify-between gap-3">
                    <EngineTag code={a.code} />
                    <span className={`font-mono text-[11px] tracking-[0.04em] ${STATUS_CLS[a.status]}`}>
                      {a.status === "RUNNING" && <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-cyan align-middle" aria-hidden="true" />}
                      {a.status}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] leading-5 text-ink-3">{a.step}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div className="mt-14 border-t border-line pt-8">
          <BlueprintMap sections={sections} />
        </div>

        {afterCp1 && (
          <p className="mt-10 text-[13px] text-ink-3">
            Prototype: see the{" "}
            <Link href="/projects/studymate" className="text-ink-2 underline underline-offset-2 hover:text-ink">
              same project at Checkpoint 3
            </Link>
            .
          </p>
        )}
      </div>
    </AppShell>
  );
}
