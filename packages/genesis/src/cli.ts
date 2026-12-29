/**
 * Dev command: runs one idea through GENESIS to Checkpoint 1 with the real model, and prints
 * the reconstruction, the questions and the cost. With --confirm it lets VISION assume every
 * answer and confirms Checkpoint 1, which also writes the narratives for §1–§6.
 *
 *   DATABASE_URL=... npx tsx packages/genesis/src/cli.ts "your idea" [--confirm]
 */
import {
  answerQuestions,
  costSummary,
  createPool,
  createProject,
  dbMeter,
  decide,
  drain,
  ensureDevUser,
  getWorkflow,
  listActive,
  migrate,
  startWorkflow,
  submitProposal,
  userActor,
  type StoredEntity,
} from "@vision/core";
import { DEFAULT_TIERS, ModelGateway } from "@vision/gateway";
import { ASSUME_MARKER, genesisHandlers, splitQuestion } from "./tasks";

const args = process.argv.slice(2);
const confirm = args.includes("--confirm");
const idea = args.filter((a) => !a.startsWith("--")).join(" ");
if (!idea) {
  console.error('usage: tsx packages/genesis/src/cli.ts "your idea" [--confirm]');
  process.exit(2);
}

const db = createPool();
await migrate(db);
const owner = await ensureDevUser(db);
const projectId = await createProject(db, owner, idea.slice(0, 60));
const actor = userActor(owner);
const user = { kind: "user_stated", excerpt_refs: [], assumption_refs: [], basis_note: null };
const sure = { level: "high", justification: "Entered by the user." };
const r = await submitProposal(db, { projectId, writer: "user", producedBy: actor, origin: "user_edit" }, {
  engine: "user", task_id: "intake", input_version: 0, open_questions: [], notes: null,
  operations: [
    { op: "create", temp_ref: "new:1", type: "Idea", payload: { raw_text: idea, submitted_at: new Date().toISOString() }, provenance: user, confidence: sure },
    { op: "create", temp_ref: "new:2", type: "ProjectContext", provenance: user, confidence: sure, payload: {
      name: null, one_line: null, purpose: "academic", deadline: null, team_size: 1, skill_level: "intermediate",
      hours_per_week: null, monthly_budget: null, project_types: [], enabled_packs: [],
    } },
  ],
});
if (r.status !== "committed") throw new Error(JSON.stringify(r));

const gw = new ModelGateway({ tiers: DEFAULT_TIERS, meter: dbMeter(db), budgetUsd: 1 });
const handlers = genesisHandlers(gw);
const t0 = Date.now();
await startWorkflow(db, projectId);
await drain(db, "cli", handlers);
const show = (w: Awaited<ReturnType<typeof getWorkflow>>) => console.log(`\n== ${w?.state} · ${w?.status}${w?.status_reason ? ` · ${w.status_reason}` : ""} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
show(await getWorkflow(db, projectId));

const print = (es: StoredEntity[]) => {
  for (const e of es) {
    const p = e.payload;
    const head = (p.statement ?? p.name ?? p.question ?? p.description ?? p.text ?? "") as string;
    console.log(`  [${e.key}] ${e.type} (${e.provenance.kind}, ${e.confidence.level}${e.status === "confirmed" ? ", confirmed" : ""}): ${head.slice(0, 160)}`);
  }
};
let active = await listActive(db, projectId);
print(active.filter((e) => !["Idea", "OpenQuestion", "SectionNarrative"].includes(e.type)));
const questions = active.filter((e) => e.type === "OpenQuestion" && e.payload.target_checkpoint === 1);
console.log("\n== Questions for Checkpoint 1");
for (const q of questions) {
  const { question, ifAssumed } = splitQuestion(q.payload.question as string);
  console.log(`  [${q.key}] (${q.payload.severity}) ${question}${ifAssumed ? `\n      if assumed: ${ifAssumed}` : ""}`);
}

if (confirm && (await getWorkflow(db, projectId))?.state === "CP1") {
  const asked = questions.filter((q) => (q.payload.question as string).includes(ASSUME_MARKER));
  if (asked.length) await answerQuestions(db, projectId, asked.map((q) => ({ key: q.key, assume: true as const })), actor);
  await decide(db, projectId, "CP1", { decision: "confirm", actor, shown: active.map((e) => e.key), recommendation: "confirm" });
  await drain(db, "cli", handlers);
  show(await getWorkflow(db, projectId));
  active = await listActive(db, projectId);
  for (const n of active.filter((e) => e.type === "SectionNarrative").sort((a, b) => (a.payload.section as number) - (b.payload.section as number))) {
    console.log(`\n§${n.payload.section}\n${n.payload.text}`);
  }
}

console.log("\n== Cost");
let total = 0;
for (const c of await costSummary(db, projectId)) {
  total += c.cost_usd;
  console.log(`  ${c.engine}.${c.task}: ${c.calls} calls, ${c.input_tokens} in / ${c.output_tokens} out, $${c.cost_usd.toFixed(4)}, ${(c.latency_ms / 1000).toFixed(1)} s${c.errors ? `, ${c.errors} errors` : ""}`);
}
console.log(`  total $${total.toFixed(4)}`);
await db.end();
