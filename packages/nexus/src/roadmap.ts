import type { StoredEntity, TaskContext, TaskOutcome } from "@vision/core";
import {
  buildSlice,
  callStructured,
  describeRejection,
  fail,
  normalizeKeys,
  ok,
  narrativeOp,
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
import { findCycles } from "./cycles";
import { NEXUS_VERSION, PROMPTS, SYSTEM } from "./prompts";
import { RoadmapNarrativeOut, RoadmapOut } from "./schemas";

/**
 * NEXUS's roadmap in Finalize (Engine Contracts 8, step 3). The model proposes milestones and work
 * packages; code does the rest, deterministically:
 * - every component the team builds is covered (a missing one gets its own work package);
 * - components in a hard dependency cycle are built in one work package (no order can satisfy G5 otherwise);
 * - a work package that builds something another one needs is pulled into the same or an earlier milestone (G5);
 * - `precedes` links follow the hard dependencies (and the model's "after" when it does not contradict them);
 * - target dates come from QUANTUM's estimates at the team's most likely weekly hours;
 * - the deadline-fit statement (template T7, check C8) and, when the plan exceeds the deadline, an open question.
 * NEXUS never squeezes an estimate to make the plan fit.
 */

const OWN: readonly EntityTypeName[] = ["Milestone", "WorkPackage"];
const READS: readonly EntityTypeName[] = [
  "ProjectContext", "TeamMember", "FunctionalRequirement", "Component", "Responsibility", "Dependency", "Estimate", "Decision", "TechnologyOption",
  "OpenQuestion", "SectionNarrative", ...OWN,
];
/** Marks the question a deadline overrun raises, so a re-run can withdraw it. */
export const OVERRUN = "Deadline overrun:";

interface Env {
  gw: ModelGateway;
  today: () => Date;
}

type Range = { low: number; likely: number; high: number };
const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
const keyOf = (k: string) => normalizeKeys(k.trim());

export interface PlanInput {
  milestones: { name: string; goal: string; demonstrable: boolean }[];
  workPackages: { name: string; description: string; milestone: number; covers: string[]; after: string[] }[];
  /** Components the team builds, in key order. */
  components: { key: string; name: string }[];
  /** Hard dependencies between components: `from` needs `to`. */
  hard: { from: string; to: string }[];
}

export interface PlannedPackage {
  name: string;
  description: string;
  milestone: number;
  covers: string[];
  /** Indexes of the packages that must finish before this one. */
  after: number[];
  note: string | null;
}

export interface Plan {
  milestones: { name: string; goal: string; demonstrable: boolean }[];
  packages: PlannedPackage[];
  /** Package indexes in build order: by milestone, then by `after`. */
  order: number[];
  fixes: string[];
}

/** The deterministic part of the roadmap (G5 holds for its output). Pure, so it is tested directly. */
export function planRoadmap(input: PlanInput): Plan {
  const fixes: string[] = [];
  const known = new Set(input.components.map((c) => c.key));
  const milestones = input.milestones.slice(0, 5).map((m, i) => ({ ...m, demonstrable: i === 0 ? true : m.demonstrable }));
  if (!milestones.length) milestones.push({ name: "First working version", goal: "The core of the must-have requirements works end to end.", demonstrable: true });
  const last = milestones.length;
  let packages: PlannedPackage[] = [];
  const seenNames = new Set<string>();
  for (const w of input.workPackages.slice(0, 16)) {
    const covers = [...new Set(w.covers.map(keyOf))].filter((k) => known.has(k));
    if (!covers.length || seenNames.has(w.name.toLowerCase())) continue;
    seenNames.add(w.name.toLowerCase());
    packages.push({ name: w.name, description: w.description, milestone: Math.min(Math.max(1, w.milestone), last), covers, after: [], note: null });
  }
  // Coverage: every component the team builds is in a work package.
  for (const c of input.components) {
    if (packages.some((w) => w.covers.includes(c.key))) continue;
    packages.push({ name: `Build ${c.name}`.slice(0, 100), description: `Build ${c.name} as designed in the architecture.`.slice(0, 500), milestone: last, covers: [c.key], after: [], note: "Added by NEXUS's coverage check: no work package covered this component." });
    fixes.push(`added a work package for ${c.key}`);
  }
  // Cycles: their components go into one package (the earliest one that covers any of them).
  const hard = input.hard.filter((d) => known.has(d.from) && known.has(d.to) && d.from !== d.to);
  for (const cycle of findCycles(hard)) {
    const holders = packages.map((w, i) => ({ w, i })).filter(({ w }) => w.covers.some((k) => cycle.includes(k)));
    holders.sort((a, b) => a.w.milestone - b.w.milestone || a.i - b.i);
    const keep = holders[0]!.w;
    for (const { w } of holders.slice(1)) w.covers = w.covers.filter((k) => !cycle.includes(k));
    keep.covers = [...new Set([...keep.covers, ...cycle])];
    keep.note = `Builds ${cycle.join(", ")} together: they depend on each other at runtime (see the cycle question).`;
    fixes.push(`kept the cycle ${cycle.join(" ↔ ")} in one work package`);
  }
  packages = packages.filter((w) => w.covers.length);
  // Order (G5): what a component needs is started no later than any package that builds the
  // component. A component may be built over several packages; the earliest one counts, so only
  // that one is pulled earlier.
  const covering = (k: string) => packages.filter((w) => w.covers.includes(k));
  const earliest = (k: string, but: PlannedPackage) => covering(k).filter((b) => b !== but).sort((x, y) => x.milestone - y.milestone || packages.indexOf(x) - packages.indexOf(y));
  for (let changed = true, guard = 0; changed && guard < 100; guard++) {
    changed = false;
    for (const d of hard) {
      for (const a of covering(d.from)) {
        if (a.covers.includes(d.to)) continue;
        const b = earliest(d.to, a)[0];
        if (b && b.milestone > a.milestone) {
          fixes.push(`moved "${b.name}" to milestone ${a.milestone}: ${d.from} needs ${d.to}`);
          b.milestone = a.milestone;
          changed = true;
        }
      }
    }
  }
  // `precedes`: hard dependencies first, then the model's "after" where it agrees with them.
  const edges = new Set<string>();
  const reaches = (from: number, to: number) => {
    const stack = [from];
    const seen = new Set<number>();
    while (stack.length) {
      const k = stack.pop()!;
      if (k === to) return true;
      for (const e of edges) {
        const [f, t] = e.split(">").map(Number) as [number, number];
        if (f === k && !seen.has(t)) seen.add(t), stack.push(t);
      }
    }
    return false;
  };
  const addEdge = (before: number, after: number) => {
    if (before === after || edges.has(`${before}>${after}`)) return;
    if (packages[before]!.milestone > packages[after]!.milestone || reaches(after, before)) return;
    edges.add(`${before}>${after}`);
  };
  // For each package that builds a component, one package that builds what it needs comes first:
  // the earliest that can without a cycle.
  for (const d of hard) {
    for (const a of covering(d.from)) {
      if (a.covers.includes(d.to)) continue;
      const ai = packages.indexOf(a);
      for (const b of earliest(d.to, a).filter((x) => x.milestone <= a.milestone)) {
        const bi = packages.indexOf(b);
        if (edges.has(`${bi}>${ai}`) || reaches(bi, ai)) break;
        if (!reaches(ai, bi)) { addEdge(bi, ai); break; }
      }
    }
  }
  const byName = new Map(packages.map((w, i) => [w.name.toLowerCase(), i]));
  input.workPackages.forEach((w) => {
    const i = byName.get(w.name.toLowerCase());
    if (i === undefined) return;
    for (const n of w.after) {
      const j = byName.get(n.toLowerCase());
      if (j !== undefined) addEdge(j, i);
    }
  });
  for (const e of edges) {
    const [f, t] = e.split(">").map(Number) as [number, number];
    packages[t]!.after.push(f);
  }
  // Build order: by milestone, then a topological sort inside it (ties by the model's order).
  const order: number[] = [];
  for (let m = 1; m <= last; m++) {
    const inM = packages.map((_, i) => i).filter((i) => packages[i]!.milestone === m);
    const done = new Set(order);
    const left = new Set(inM);
    while (left.size) {
      const next = [...left].find((i) => packages[i]!.after.every((j) => done.has(j) || !left.has(j)))!;
      order.push(next);
      done.add(next);
      left.delete(next);
    }
  }
  // Milestones left empty by the moves are dropped and the rest renumbered.
  const used = [...new Set(packages.map((w) => w.milestone))].sort((a, b) => a - b);
  const renumber = new Map(used.map((m, i) => [m, i + 1]));
  for (const w of packages) w.milestone = renumber.get(w.milestone)!;
  const kept = used.map((m) => milestones[m - 1]!);
  if (kept.length) kept[0] = { ...kept[0]!, demonstrable: true };
  if (kept.length < milestones.length) fixes.push(`dropped ${milestones.length - kept.length} empty milestone(s)`);
  return { milestones: kept, packages, order, fixes };
}

export interface Schedule {
  /** Most likely hours per week for the whole team; null when the hours are unknown. */
  weekly: number | null;
  learning: number;
  /** Most likely build hours per milestone (1-based index → hours). */
  hours: number[];
  dates: (string | null)[];
  /** The deadline-fit statement (T7). */
  fit: string;
  exceeds: { low: number; high: number } | null;
}

const addDays = (d: Date, days: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + days * 86_400_000).toISOString().slice(0, 10);

/** Target dates and the deadline fit, from QUANTUM's estimates (deterministic). */
export function schedule(plan: Plan, opts: {
  componentHours: Map<string, Range>;
  projectEffort: Range | null;
  hoursPerWeek: Range | null;
  teamSize: number;
  deadline: string | null;
  today: Date;
}): Schedule {
  const coverCount = new Map<string, number>();
  for (const w of plan.packages) for (const k of w.covers) coverCount.set(k, (coverCount.get(k) ?? 0) + 1);
  const pkgHours = (w: PlannedPackage) => w.covers.reduce((a, k) => a + (opts.componentHours.get(k)?.likely ?? 0) / coverCount.get(k)!, 0);
  const hours = plan.milestones.map((_, i) => Math.round(plan.packages.filter((w) => w.milestone === i + 1).reduce((a, w) => a + pkgHours(w), 0)));
  const build = [...opts.componentHours.values()].reduce((a, r) => a + r.likely, 0);
  // QUANTUM's whole-project effort is the components plus learning hours: the difference is learned first.
  const learning = Math.max(0, Math.round((opts.projectEffort?.likely ?? build) - build));
  const weekly = opts.hoursPerWeek ? opts.hoursPerWeek.likely * Math.max(1, opts.teamSize) : null;
  let cum = learning;
  const dates = hours.map((h) => {
    cum += h;
    return weekly ? addDays(opts.today, Math.ceil(cum / weekly) * 7) : null;
  });
  const effort = opts.projectEffort ?? { low: build, likely: build, high: build };
  if (!opts.deadline) return { weekly, learning, hours, dates, fit: "No deadline was given, so the deadline fit cannot be checked.", exceeds: null };
  if (!weekly) return { weekly, learning, hours, dates, fit: "The weekly hours are not known, so the deadline fit cannot be checked.", exceeds: null };
  const weeksLeft = (Date.parse(`${opts.deadline}T00:00:00Z`) - Date.UTC(opts.today.getUTCFullYear(), opts.today.getUTCMonth(), opts.today.getUTCDate())) / (7 * 86_400_000);
  const need = (h: number) => h / weekly;
  const fmt = (n: number) => `${n} week${n === 1 ? "" : "s"}`;
  const basis = `${effort.likely} hours most likely (${effort.low}–${effort.high}) at about ${weekly} hours a week, with ${Math.max(0, Math.round(weeksLeft * 10) / 10)} weeks left before ${opts.deadline}`;
  if (need(effort.likely) <= weeksLeft) {
    const slack = Math.floor(weeksLeft - need(effort.likely));
    const over = Math.ceil(need(effort.high) - weeksLeft);
    return { weekly, learning, hours, dates, exceeds: null,
      fit: `Fits with ${fmt(slack)} of slack (${basis}).${over > 0 ? ` At the high estimate it would exceed the deadline by ${fmt(over)}.` : ""}` };
  }
  const low = Math.max(0, Math.ceil(need(effort.low) - weeksLeft));
  const high = Math.max(low, Math.ceil(need(effort.high) - weeksLeft));
  return { weekly, learning, hours, dates, exceeds: { low, high },
    fit: `Exceeds the deadline by ${low === 0 ? `up to ${fmt(high)}` : low === high ? fmt(high) : `${low}–${high} weeks`} (${basis}); see §28.` };
}

const call = <S extends Parameters<typeof callStructured>[1]["schema"]>(env: Env, ctx: TaskContext, tier: "R" | "F", name: string, schema: S, user: string, maxOut: number, version: string) =>
  callStructured(env.gw, { tier, schemaName: name, schema, system: SYSTEM, user, maxOutputTokens: maxOut, reasoningEffort: "low", meta: taskMeta(ctx, "NEXUS", version), signal: ctx.signal, onWait: ctx.extendDeadline });

function effortOf(s: Slice, subject: string): Range | null {
  const e = s.ofType("Estimate").find((x) => p(x).subject === subject && p(x).quantity === "effort_hours");
  return e ? (p(e).range as Range) : null;
}

export async function roadmap(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  let s = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const cx = s.ofType("ProjectContext")[0];
  const ctxView = (cx?.payload ?? null) as ProjectContextView | null;
  const built = s.ofType("Component").filter((c) => !p(c).is_external);
  const componentHours = new Map(built.map((c) => [c.key, effortOf(s, c.key)]).filter((x): x is [string, Range] => !!x[1]));
  const projectEffort = cx ? effortOf(s, cx.key) : null;
  const hard = s.ofType("Dependency").filter((d) => p(d).strength === "hard").map((d) => ({ from: String(p(d).from), to: String(p(d).to) }));
  const mustFor = (c: StoredEntity) => s.relations.filter((r) => r.from_key === c.key && r.link_type === "implements").map((r) => s.byKey.get(r.to_key)).filter((f) => f && p(f).priority === "must").map((f) => f!.key);
  const user = [
    projectContextBlock(ctxView),
    `Components the team builds (with QUANTUM's effort estimate and the must-have requirements each implements):\n${built.map((c) => {
      const h = componentHours.get(c.key);
      const m = mustFor(c);
      return `[${c.key}] ${p(c).name}: ${String(p(c).purpose ?? "").slice(0, 160)}${h ? ` · ${h.low}–${h.high} h` : ""}${m.length ? ` · must: ${m.join(", ")}` : ""}`;
    }).join("\n")}`,
    `Must-have requirements:\n${s.ofType("FunctionalRequirement").filter((f) => p(f).priority === "must").map((f) => `[${f.key}] ${p(f).statement}`).join("\n") || "none"}`,
    `Hard dependencies (the first needs the second):\n${hard.filter((d) => d.to.startsWith("CMP-")).map((d) => `${d.from} needs ${d.to}`).join("\n") || "none"}`,
    PROMPTS.roadmap.task,
  ].join("\n\n");
  const r = await call(env, ctx, "R", "nexus_roadmap", RoadmapOut, user, 2600, PROMPTS.roadmap.version);
  const plan = planRoadmap({
    milestones: r.data.milestones,
    workPackages: r.data.work_packages,
    components: built.map((c) => ({ key: c.key, name: String(p(c).name) })),
    hard: hard.filter((d) => d.to.startsWith("CMP-")),
  });
  const sch = schedule(plan, {
    componentHours, projectEffort, teamSize: Number((ctxView as { team_size?: number } | null)?.team_size ?? 1),
    hoursPerWeek: ((cx && p(cx).hours_per_week) ?? null) as Range | null, deadline: ((cx && p(cx).deadline) ?? null) as string | null, today: env.today(),
  });
  const team = s.ofType("TeamMember");
  const assignee = team.length === 1 ? team[0]!.key : null;

  // Earlier roadmap output is withdrawn and the new one written in one proposal.
  const ops: Op[] = s.entities
    .filter((e) => (OWN.includes(e.type) && e.creator === "NEXUS" && (e.status === "proposed" || e.status === "stale")) ||
      (e.type === "OpenQuestion" && e.creator === "NEXUS" && String(p(e).question).startsWith(OVERRUN) && p(e).state === "open"))
    .map((e) => ({ op: "retire", id: e.key, to: "rejected", replacement: null, reason: "Replaced by a new roadmap." }));
  // Temporary references: milestones are new:1…, work packages follow, the question last.
  const mRef = (i: number) => `new:${i}`;
  const wRef = (i: number) => `new:${plan.milestones.length + i}`;
  const basis = (note: string) => ({ provenance: { kind: "inference" as const, excerpt_refs: [], assumption_refs: [], basis_note: note.slice(0, 300) }, confidence: { level: "medium" as const, justification: "Ordered by NEXUS from the dependencies; dates computed from QUANTUM's estimates." } });
  plan.milestones.forEach((m, i) => ops.push({ op: "create", temp_ref: mRef(i + 1), type: "Milestone",
    payload: { name: m.name, goal: m.goal, sequence: i + 1, target_date: sch.dates[i] ?? null, demonstrable: m.demonstrable },
    ...basis(sch.dates[i] ? `Target date: cumulative most likely hours (${sch.learning} h of learning first) at ${sch.weekly} hours a week.` : "No target date: the weekly hours are not known.") }));
  const links: Op[] = [];
  plan.packages.forEach((w, i) => {
    ops.push({ op: "create", temp_ref: wRef(i + 1), type: "WorkPackage",
      payload: { name: w.name, description: w.description, milestone: mRef(w.milestone), covers: w.covers, assignee },
      ...basis(w.note ?? "Proposed by NEXUS from the components and their dependencies.") });
    for (const j of w.after) links.push({ op: "link", link_type: "precedes", from: wRef(j + 1), to: wRef(i + 1) });
  });
  if (sch.exceeds && cx) {
    ops.push({ op: "create", temp_ref: wRef(plan.packages.length + 1), type: "OpenQuestion",
      payload: { question: `${OVERRUN} ${sch.fit.replace(/; see §28\.$/, ".")} What should change: the scope, the deadline or the weekly hours?`.slice(0, 400), raised_by: `NEXUS ${NEXUS_VERSION}`, severity: "affects_section", about: [cx.key, ...(projectEffort ? [s.ofType("Estimate").find((x) => p(x).subject === cx.key && p(x).quantity === "effort_hours")!.key] : [])], target_checkpoint: null, state: "open", resolution: null, route: "checkpoint" },
      provenance: { kind: "derived", excerpt_refs: [], assumption_refs: [], basis_note: "Computed by NEXUS from QUANTUM's effort range, the weekly hours and the deadline." },
      confidence: { level: "high", justification: "Arithmetic on the stated hours and QUANTUM's range." } });
  }
  const sub = await submitInBatches(withProducedBy(ctx, PROMPTS.roadmap.version, r.calls.at(-1)?.modelId), "NEXUS", [...ops, ...links]);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  await ctx.progress(1, 2, `${plan.milestones.length} milestones · ${plan.packages.length} work packages${plan.fixes.length ? ` · ${plan.fixes.length} order fix${plan.fixes.length > 1 ? "es" : ""}` : ""} · ${sch.exceeds ? "exceeds the deadline" : "deadline fit checked"}`);

  // Section 26: the deadline fit is computed text, put first so it is never reworded (C8).
  s = await buildSlice(ctx.db, ctx.job.project_id, READS);
  const mls = s.ofType("Milestone").sort((a, b) => Number(p(a).sequence) - Number(p(b).sequence));
  const wps = s.ofType("WorkPackage");
  const lines = mls.map((m) => {
    const inM = wps.filter((w) => p(w).milestone === m.key).map((w) => `  [${w.key}] ${p(w).name}: builds ${(p(w).covers as string[]).join(", ")}${s.relations.some((r) => r.to_key === w.key && r.link_type === "precedes") ? ` (starts only after ${s.relations.filter((r) => r.to_key === w.key && r.link_type === "precedes").map((r) => r.from_key).join(" and ")} ${s.relations.filter((r) => r.to_key === w.key && r.link_type === "precedes").length > 1 ? "are" : "is"} done)` : " (no work package must finish first)"}`);
    return `[${m.key}] ${p(m).sequence}. ${p(m).name}${p(m).demonstrable ? " (demonstrable)" : ""}: ${p(m).goal} Target date: ${p(m).target_date ?? "not computed"}. About ${sch.hours[Number(p(m).sequence) - 1] ?? 0} h.\n${inM.join("\n")}`;
  });
  const n = await call(env, ctx, "F", "nexus_roadmap_narrative", RoadmapNarrativeOut,
    `${projectContextBlock(ctxView)}\n\nRoadmap:\n${lines.join("\n")}\n\nLearning first: about ${sch.learning} h.\nDeadline fit (computed): ${sch.fit}\n\n${PROMPTS.roadmapNarrative.task}`,
    1800, PROMPTS.roadmapNarrative.version);
  const keys = new Set(s.entities.map((e) => e.key));
  const payload = {
    section: 26,
    text: `Deadline fit: ${sch.fit}\n\n${normalizeKeys(n.data.text)}`.slice(0, 6000),
    mentions: [...new Set([...mls.map((m) => m.key), ...n.data.mentions.map(keyOf)])].filter((m) => keys.has(m)).slice(0, 100),
    not_applicable: false, na_justification: null, depth: "basic", gaps_note: null,
  };
  const sub2 = await submitInBatches(withProducedBy(ctx, PROMPTS.roadmapNarrative.version, n.calls.at(-1)?.modelId), "NEXUS",
    [narrativeOp(s.ofType("SectionNarrative").find((x) => p(x).section === 26), payload, "new:1", "Written from NEXUS's roadmap; the deadline fit is computed.")]);
  if (!sub2.ok) return fail(describeRejection(sub2.result), false);
  await ctx.progress(2, 2, "section 26 written");
  return ok;
}
