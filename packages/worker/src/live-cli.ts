/**
 * Dev command: runs one idea with the real model through every built engine: GENESIS to
 * Checkpoint 1, then (letting VISION assume every answer and confirming Checkpoint 1) the
 * narratives for §1–§6 and Research with COGNITO and ORACLE against the real sources. Prints
 * what each engine produced, the research log and the cost.
 *
 *   NODE_USE_ENV_PROXY=1 DATABASE_URL=... npx tsx packages/worker/src/live-cli.ts "your idea"
 */
import {
  answerQuestions,
  costSummary,
  createPool,
  createProject,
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
import { ASSUME_MARKER, splitQuestion } from "@vision/genesis";
import { engineHandlers } from "./index";

const args = process.argv.slice(2);
const confirm = !args.includes("--no-confirm");
const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? null;
const deadline = flag("deadline");
const hours = flag("hours")?.split("-").map(Number) ?? null;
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
      name: null, one_line: null, purpose: "academic", deadline, team_size: 1, skill_level: "intermediate",
      hours_per_week: hours ? { low: hours[0], likely: (hours[0]! + hours[1]!) / 2, high: hours[1], unit: "hours/week" } : null, monthly_budget: null, project_types: [], enabled_packs: [],
    } },
  ],
});
if (r.status !== "committed") throw new Error(JSON.stringify(r));

const handlers = engineHandlers(db, { budgetUsd: 1 });
const t0 = Date.now();
await startWorkflow(db, projectId);
await drain(db, "cli", handlers);
const show = (w: Awaited<ReturnType<typeof getWorkflow>>) => console.log(`\n== ${w?.state} · ${w?.status}${w?.status_reason ? ` · ${w.status_reason}` : ""} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
show(await getWorkflow(db, projectId));

const print = (es: StoredEntity[]) => {
  for (const e of es) {
    const p = e.payload;
    const head = (p.statement ?? p.name ?? p.skill ?? p.question ?? p.description ?? p.text ?? "") as string;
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
  console.log("\n== Research");
  print(active.filter((e) => ["Concept", "Prerequisite", "ExistingSolution", "Approach", "Limitation"].includes(e.type)));
  for (const c of active.filter((e) => e.type === "ResearchCoverage")) console.log(`  [${c.key}] ${c.payload.category}: ${c.payload.status}, ${c.payload.result_count} kept · ${(c.payload.queries as string[]).join(" / ")}${c.payload.failure_note ? ` · ${c.payload.failure_note}` : ""}`);
  for (const s of active.filter((e) => e.type === "Source")) console.log(`  [${s.key}] ${s.payload.source_type} tier ${s.payload.credibility_tier}: ${s.payload.title} <${s.payload.url}>`);
  for (const x of active.filter((e) => e.type === "SourceExcerpt")) console.log(`  [${x.key}] (${x.payload.source}) "${String(x.payload.quote).slice(0, 200)}"`);
  console.log("\n== Validation");
  print(active.filter((e) => ["FeasibilityFinding", "DifferentiationPoint", "Estimate"].includes(e.type)));
  for (const k of active.filter((e) => e.type === "Risk")) console.log(`  [${k.key}] Risk ${k.payload.category} ${k.payload.likelihood}×${k.payload.impact}=${k.payload.score}: ${String(k.payload.statement).slice(0, 140)}`);
  for (const a of active.filter((e) => e.type === "Assumption")) console.log(`  [${a.key}] ${a.payload.status}: ${String(a.payload.statement).slice(0, 100)}${a.payload.validation_note ? ` · ${String(a.payload.validation_note).slice(0, 140)}` : ""}`);
  for (const e of active.filter((e) => e.type === "Estimate")) console.log(`  [${e.key}] ${JSON.stringify(e.payload.range)} · ${e.payload.notes}`);
  for (const v of active.filter((e) => e.type === "FeasibilityVerdict")) console.log(`\n  VERDICT [${v.key}] ${v.payload.verdict} (${v.confidence.level})\n  ${v.payload.reasoning}\n  required: ${(v.payload.required_changes as string[]).join(" | ")}\n  basis: ${v.provenance.basis_note}`);
  for (const q of active.filter((e) => e.type === "OpenQuestion" && e.payload.target_checkpoint === 2)) console.log(`  [${q.key}] CP2 question (${q.payload.raised_by}): ${String(q.payload.question).slice(0, 220)}`);
  const { rows: log } = await db.query(`SELECT adapter, kind, query, url, outcome, note FROM research_log WHERE project_id = $1 ORDER BY id`, [projectId]);
  console.log("\n== Research log");
  for (const l of log) console.log(`  ${l.adapter} ${l.kind} ${l.outcome}${l.query ? ` "${l.query}"` : ""}${l.url ? ` ${l.url}` : ""}${l.note ? ` · ${String(l.note).slice(0, 140)}` : ""}`);
  // Checkpoint 2: proceed to architecture (the live runner's stand-in for the user), then print the design.
  if ((await getWorkflow(db, projectId))?.state === "CP2" && !args.includes("--stop-at-cp2")) {
    await decide(db, projectId, "CP2", { decision: "proceed", actor, shown: [], recommendation: null });
    await drain(db, "cli", handlers);
    show(await getWorkflow(db, projectId));
    active = await listActive(db, projectId);
    const name = (k: unknown) => { const e = active.find((x) => x.key === k); return e ? `${e.key} ${e.payload.name ?? ""}` : String(k); };
    console.log("\n== Architecture");
    for (const c of active.filter((e) => e.type === "Component")) console.log(`  [${c.key}] ${c.payload.kind}${c.payload.is_external ? " (external)" : ""}: ${c.payload.name} · ${String(c.payload.purpose).slice(0, 120)}`);
    for (const r of active.filter((e) => e.type === "Responsibility")) console.log(`    [${r.key}] ${r.payload.component}: ${String(r.payload.statement).slice(0, 120)}`);
    for (const i of active.filter((e) => e.type === "Interface")) console.log(`  [${i.key}] ${i.payload.style} ${i.payload.name}: ${name(i.payload.provider)} → ${(i.payload.consumers as string[]).map(name).join(", ")} · ${(i.payload.operations as { name: string }[]).map((o) => o.name).join("; ")}`);
    for (const d of active.filter((e) => e.type === "DataEntity")) console.log(`  [${d.key}] entity ${d.payload.name}: ${(d.payload.attributes as { name: string }[]).map((a) => a.name).join(", ")}`);
    for (const d of active.filter((e) => e.type === "DataStore")) console.log(`  [${d.key}] store ${d.payload.kind} ${d.payload.name}: holds ${(d.payload.holds as string[]).join(", ")}`);
    for (const i of active.filter((e) => e.type === "InfrastructureElement")) console.log(`  [${i.key}] infra ${i.payload.kind} ${i.payload.name}: ${String(i.payload.sizing ?? "").slice(0, 100)}`);
    for (const d of active.filter((e) => e.type === "Dependency")) console.log(`  [${d.key}] ${name(d.payload.from)} → ${name(d.payload.to)} (${d.payload.kind}, ${d.payload.strength})`);
    for (const f of active.filter((e) => e.type === "DataFlow")) console.log(`  [${f.key}] flow ${name(f.payload.from)} → ${name(f.payload.to)}${f.payload.sensitive ? " (sensitive)" : ""}: ${String(f.payload.description).slice(0, 100)}`);
    console.log("\n== Decisions");
    for (const d of active.filter((e) => e.type === "Decision")) {
      console.log(`  [${d.key}] ${d.payload.question} · recommended ${name(d.payload.recommended)} · ${d.provenance.basis_note ?? ""}`);
      for (const c of active.filter((e) => e.type === "Criterion" && e.payload.decision === d.key)) console.log(`    criterion [${c.key}] ${c.payload.name} weight ${c.payload.weight}`);
      for (const o of d.payload.options as string[]) console.log(`    option ${name(o)}: ${active.filter((e) => e.type === "Score" && e.payload.decision === d.key && e.payload.option === o).map((s) => `${s.payload.criterion}=${s.payload.value}`).join(" ")}`);
    }
    console.log("\n== Estimates");
    for (const e of active.filter((e) => e.type === "Estimate")) console.log(`  [${e.key}] ${e.payload.quantity} ${e.payload.subject}: ${JSON.stringify(e.payload.range)} · ${String(e.payload.notes ?? "").slice(0, 200)}`);
    for (const q of active.filter((e) => e.type === "OpenQuestion" && e.payload.target_checkpoint === 3)) console.log(`  [${q.key}] CP3 question (${q.payload.raised_by}): ${String(q.payload.question).slice(0, 220)}`);
    for (const n of active.filter((e) => e.type === "SectionNarrative" && (e.payload.section as number) >= 13).sort((a, b) => (a.payload.section as number) - (b.payload.section as number))) console.log(`\n§${n.payload.section}\n${n.payload.text}`);
  }
  const { rows: jobs } = await db.query(`SELECT stage, engine, task, status, error FROM jobs WHERE project_id = $1 ORDER BY created_at`, [projectId]);
  console.log("\n== Jobs");
  for (const j of jobs) console.log(`  ${j.stage} ${j.engine}.${j.task}: ${j.status}${j.error ? ` · ${j.error}` : ""}`);
}

console.log("\n== Cost");
let total = 0;
for (const c of await costSummary(db, projectId)) {
  total += c.cost_usd;
  console.log(`  ${c.engine}.${c.task}: ${c.calls} calls, ${c.input_tokens} in / ${c.output_tokens} out, $${c.cost_usd.toFixed(4)}, ${(c.latency_ms / 1000).toFixed(1)} s${c.errors ? `, ${c.errors} errors` : ""}`);
}
console.log(`  total $${total.toFixed(4)}`);
await db.end();
