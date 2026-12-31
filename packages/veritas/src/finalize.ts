import type { StoredEntity, TaskContext, TaskOutcome } from "@vision/core";
import {
  availableHours,
  buildSlice,
  callStructured,
  componentLines,
  describeRejection,
  fail,
  interfaceLines,
  narrativeOp,
  normalizeKeys,
  ok,
  projectContextBlock,
  submitInBatches,
  taskMeta,
  withProducedBy,
  type Op,
  type ProjectContextView,
  type Slice,
} from "@vision/engine-kit";
import type { ModelGateway } from "@vision/gateway";
import type { EntityTypeName } from "@vision/model";
import { PROMPTS, SYSTEM } from "./prompts";
import { CoverOut, FinalNarrativesOut, TestsOut } from "./schemas";

/**
 * VERITAS in Finalize (Engine Contracts 6, step 5): the test strategy, checked so every must-have
 * requirement is verified (G10, with one follow-up call for the ones left out), mitigations for
 * high risks that lack one (G11), then sections 23 and 27. The coverage figure is computed in code
 * and stated first in §27. Tests are designed, never run (D8). The ML pack's metric targets and
 * experiment plans are not built yet.
 */

const READS: readonly EntityTypeName[] = [
  "ProjectContext", "FunctionalRequirement", "NonFunctionalRequirement", "Component", "Responsibility", "Interface", "DataFlow",
  "Risk", "Assumption", "Milestone", "Decision", "TechnologyOption", "TestStrategyItem", "SectionNarrative", "Estimate",
];

interface Env {
  gw: ModelGateway;
  today: () => Date;
}

/** Drops a first line that only repeats the section's title (the reader adds the heading). */
export function withoutTitle(text: string, title: string): string {
  const [first, ...rest] = text.split("\n");
  const bare = (x: string) => x.toLowerCase().replace(/^(section\s*\d+|§\s*\d+)\s*[:.—–-]?\s*/, "").replace(/[^a-z ]/g, "").trim();
  return rest.length && bare(first!) === bare(title) ? rest.join("\n").replace(/^\s+/, "") : text;
}
const TITLES: Record<number, string> = { 23: "Risk analysis", 27: "Testing and evaluation strategy" };

type TestT = { level: string; description: string; method: string; exit_criterion: string; verifies: string[] };
const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
const keyOf = (k: string) => normalizeKeys(k.trim());

const call = <S extends Parameters<typeof callStructured>[1]["schema"]>(env: Env, ctx: TaskContext, tier: "R" | "F", name: string, schema: S, user: string, maxOut: number, version: string) =>
  callStructured(env.gw, { tier, schemaName: name, schema, system: SYSTEM, user, maxOutputTokens: maxOut, reasoningEffort: "low", meta: taskMeta(ctx, "VERITAS", version), signal: ctx.signal, onWait: ctx.extendDeadline });

/** Must-have requirements (FR and NFR) not verified by any test. */
export function unverifiedMusts(s: Slice): StoredEntity[] {
  return [...s.ofType("FunctionalRequirement"), ...s.ofType("NonFunctionalRequirement")]
    .filter((r) => p(r).priority === "must" && !s.relations.some((x) => x.to_key === r.key && x.link_type === "verifies"));
}

function requirementLines(s: Slice, only?: ReadonlySet<string>): string[] {
  const pick = (f: StoredEntity) => (only ? only.has(f.key) : p(f).priority === "must" || p(f).priority === "should");
  const frs = s.ofType("FunctionalRequirement").filter(pick).map((f) =>
    `[${f.key}] (${p(f).priority}) ${p(f).statement}${(p(f).acceptance_criteria as string[]).length ? ` Acceptance: ${(p(f).acceptance_criteria as string[]).join("; ")}` : ""}`);
  const nfrs = s.ofType("NonFunctionalRequirement").filter(pick).map((f) =>
    `[${f.key}] (${p(f).priority}, ${p(f).category}) ${p(f).statement}${p(f).target ? ` Target: ${p(f).target}` : " Target: none set"}`);
  return [...frs, ...nfrs];
}

function riskLines(s: Slice): string[] {
  return s.ofType("Risk").sort((a, b) => Number(p(b).score ?? 0) - Number(p(a).score ?? 0)).map((r) =>
    `[${r.key}] ${p(r).category} · score ${p(r).score ?? "unscored"}: ${p(r).statement} Mitigation: ${p(r).mitigation ?? "none"}${p(r).contingency ? ` Contingency: ${p(r).contingency}` : ""}${s.relations.filter((x) => x.from_key === r.key && x.link_type === "affects").length ? ` Affects: ${s.relations.filter((x) => x.from_key === r.key && x.link_type === "affects").map((x) => x.to_key).join(", ")}` : ""}`);
}

/** Creates and `verifies` links for the tests the model designed; unknown keys are dropped, a test that verifies nothing is dropped. */
function testOps(s: Slice, tests: TestT[], start: number): { ops: Op[]; links: Op[] } {
  const verifiable = new Set([...s.ofType("FunctionalRequirement"), ...s.ofType("NonFunctionalRequirement"), ...s.ofType("Interface")].map((e) => e.key));
  const ops: Op[] = [];
  const links: Op[] = [];
  const seen = new Set<string>();
  let n = start;
  for (const t of tests) {
    const verifies = [...new Set(t.verifies.map(keyOf))].filter((k) => verifiable.has(k));
    const id = t.description.trim().toLowerCase();
    if (!verifies.length || seen.has(id)) continue;
    seen.add(id);
    const ref = `new:${n++}`;
    ops.push({ op: "create", temp_ref: ref, type: "TestStrategyItem",
      payload: { level: t.level, description: t.description, method: t.method, exit_criterion: t.exit_criterion },
      provenance: { kind: "inference", excerpt_refs: [], assumption_refs: [], basis_note: "Designed by VERITAS from the requirements, their acceptance criteria and the interfaces. Designed, not run." },
      confidence: { level: "medium", justification: "Follows from the stated requirements and acceptance criteria." } });
    for (const k of verifies) links.push({ op: "link", link_type: "verifies", from: ref, to: k });
  }
  return { ops, links };
}

export async function finalize(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  let s = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const cx = (s.ofType("ProjectContext")[0]?.payload ?? null) as ProjectContextView | null;
  const needMitigation = s.ofType("Risk").filter((r) => Number(p(r).score ?? 0) >= 15 && !p(r).mitigation);
  const sensitive = s.ofType("DataFlow").filter((f) => p(f).sensitive).map((f) => `[${f.key}] ${p(f).from} → ${p(f).to}: ${String(p(f).description).slice(0, 140)}`);
  const t = await call(env, ctx, "R", "veritas_tests", TestsOut, [
    projectContextBlock(cx),
    `Requirements:\n${requirementLines(s).join("\n")}`,
    `Components:\n${componentLines(s, false).join("\n")}`,
    `Interfaces:\n${interfaceLines(s, false).join("\n") || "none"}`,
    `Data flows carrying sensitive data:\n${sensitive.join("\n") || "none"}`,
    `Risks needing a mitigation:\n${needMitigation.map((r) => `[${r.key}] score ${p(r).score}: ${p(r).statement}`).join("\n") || "none"}`,
    PROMPTS.tests.task,
  ].join("\n\n"), 3200, PROMPTS.tests.version);

  const retire: Op[] = s.ofType("TestStrategyItem").filter((e) => e.creator === "VERITAS" && (e.status === "proposed" || e.status === "stale"))
    .map((e) => ({ op: "retire", id: e.key, to: "rejected", replacement: null, reason: "Replaced by a new test strategy." }));
  const { ops, links } = testOps(s, t.data.tests, 1);
  const mit: Op[] = [];
  for (const m of t.data.mitigations) {
    const r = needMitigation.find((x) => x.key === keyOf(m.risk));
    if (r && !mit.some((o) => o.id === r.key)) mit.push({ op: "update", id: r.key, base_version: r.version, payload: { ...p(r), mitigation: m.mitigation, contingency: p(r).contingency ?? m.contingency }, provenance: r.provenance, confidence: r.confidence });
  }
  const sub = await submitInBatches(withProducedBy(ctx, PROMPTS.tests.version, t.calls.at(-1)?.modelId), "VERITAS", [...retire, ...ops, ...links, ...mit]);
  if (!sub.ok) return fail(describeRejection(sub.result), false);

  // G10: one follow-up for the must-have requirements left out; what is still missing is acknowledged at the exit gate.
  s = await buildSlice(ctx.db, ctx.job.project_id, READS);
  let missing = unverifiedMusts(s);
  let extra = 0;
  if (missing.length) {
    const c = await call(env, ctx, "F", "veritas_cover", CoverOut,
      `Requirements not yet verified:\n${requirementLines(s, new Set(missing.map((r) => r.key))).join("\n")}\n\nInterfaces:\n${interfaceLines(s, false).join("\n") || "none"}\n\n${PROMPTS.cover.task}`,
      1600, PROMPTS.cover.version);
    const add = testOps(s, c.data.tests.map((x) => ({ ...x, verifies: x.verifies.filter((k) => missing.some((r) => r.key === keyOf(k)) || keyOf(k).startsWith("IFC-")) })), 1);
    extra = add.ops.length;
    if (extra) {
      const sub2 = await submitInBatches(withProducedBy(ctx, PROMPTS.cover.version, c.calls.at(-1)?.modelId), "VERITAS", [...add.ops, ...add.links]);
      if (!sub2.ok) return fail(describeRejection(sub2.result), false);
      s = await buildSlice(ctx.db, ctx.job.project_id, READS);
      missing = unverifiedMusts(s);
    }
  }
  const musts = [...s.ofType("FunctionalRequirement"), ...s.ofType("NonFunctionalRequirement")].filter((r) => p(r).priority === "must");
  const coverage = `${musts.length - missing.length} of ${musts.length} must-have requirement${musts.length === 1 ? " is" : "s are"} verified by at least one test${missing.length ? `; not verified: ${missing.map((r) => r.key).join(", ")} (listed in §28)` : ""}.`;
  await ctx.progress(1, 2, `${s.ofType("TestStrategyItem").length} tests${extra ? ` (${extra} added for coverage)` : ""} · ${coverage.split(";")[0]!.replace(/\.$/, "")}${mit.length ? ` · ${mit.length} mitigation${mit.length > 1 ? "s" : ""} added` : ""}`);

  // Sections 23 and 27.
  const tests = s.ofType("TestStrategyItem").map((x) => `[${x.key}] ${p(x).level}: ${p(x).description} Verifies ${s.relations.filter((r) => r.from_key === x.key && r.link_type === "verifies").map((r) => r.to_key).join(", ")}. Passes when: ${p(x).exit_criterion}`);
  // Risks were written at Validate; the effort estimate came later (Architect). Give the current figures.
  const cxKey = s.ofType("ProjectContext")[0]?.key;
  const est = cxKey ? s.ofType("Estimate").find((e) => p(e).subject === cxKey && p(e).quantity === "effort_hours") : undefined;
  const er = est ? (p(est).range as { low: number; likely: number; high: number }) : null;
  const cap = cx ? availableHours(cx, env.today()) : null;
  const figures = [
    er ? `Current effort estimate (QUANTUM, after the architecture): ${er.likely} h most likely (${er.low}–${er.high} h).` : null,
    cap ? `Time available before the deadline: ${cap.low}–${cap.high} h over ${cap.weeks} weeks.` : null,
  ].filter(Boolean).join("\n");
  const n = await call(env, ctx, "F", "veritas_final_narratives", FinalNarrativesOut,
    `${projectContextBlock(cx)}${figures ? `\n\nCurrent figures:\n${figures}` : ""}\n\nRisks, highest score first:\n${riskLines(s).join("\n") || "none"}\n\nTests:\n${tests.join("\n")}\n\nCoverage (computed): ${coverage}\n\n${PROMPTS.finalNarratives.task}`,
    3000, PROMPTS.finalNarratives.version);
  const keys = new Set(s.entities.map((e) => e.key));
  const nar: Op[] = [];
  let k = 1;
  for (const section of [23, 27]) {
    const x = n.data.sections.find((y) => y.section === section);
    if (!x) continue;
    const body = withoutTitle(normalizeKeys(x.text), TITLES[section]!);
    const text = section === 27 ? `Coverage: ${coverage}\n\n${body}` : body;
    const payload = { section, text: text.slice(0, 6000), mentions: [...new Set(x.mentions.map(keyOf))].filter((m) => keys.has(m)).slice(0, 100), not_applicable: false, na_justification: null, depth: "basic", gaps_note: null };
    nar.push(narrativeOp(s.ofType("SectionNarrative").find((y) => p(y).section === section), payload, `new:${k++}`, section === 27 ? "Written from VERITAS's test strategy; the coverage is computed." : "Written from the scored risks and their mitigations."));
  }
  const sub3 = await submitInBatches(withProducedBy(ctx, PROMPTS.finalNarratives.version, n.calls.at(-1)?.modelId), "VERITAS", nar);
  if (!sub3.ok) return fail(describeRejection(sub3.result), false);
  await ctx.progress(2, 2, `sections ${nar.map((o) => (o.payload as { section: number }).section).join(", ") || "none"} written`);
  return ok;
}
