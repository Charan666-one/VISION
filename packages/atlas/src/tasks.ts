import type { HandlerRegistry, StoredEntity, TaskContext, TaskOutcome } from "@vision/core";
import {
  RefMap,
  buildSlice,
  callStructured,
  componentLines,
  dataLines,
  decisionLines,
  describeRejection,
  fail,
  guarded,
  infrastructureLines,
  interfaceLines,
  narrativeOp,
  normalizeKeys,
  ok,
  out,
  projectContextBlock,
  serializeBrief,
  submitInBatches,
  taskMeta,
  withProducedBy,
  type Op,
  type ProjectContextView,
  type Slice,
} from "@vision/engine-kit";
import type { ModelGateway } from "@vision/gateway";
import type { EntityTypeName } from "@vision/model";
import { ATLAS_VERSION, PROMPTS, SYSTEM } from "./prompts";
import { AssignOut, DataOut, DecomposeOut, InfraOut, InterfacesOut, NarrativesOut, TechOut } from "./schemas";

/**
 * ATLAS in Architect (Engine Contracts 7): decomposes the confirmed requirements into components,
 * then interfaces and the conceptual data design, then the key technology decisions (options and
 * criteria; QUANTUM scores them and the user decides at Checkpoint 3), then infrastructure and
 * sections 13–15 and 18–21. Everything is design-level description, never code (D6).
 *
 * Each step makes calls small enough for the free plan's per-minute limit (D33): the contract's
 * four large calls are split, and narratives go to the F tier.
 */

const OWN: readonly EntityTypeName[] = ["Component", "Responsibility", "Interface", "DataEntity", "DataStore", "InfrastructureElement", "TechnologyOption", "Decision", "Criterion"];
const READS: readonly EntityTypeName[] = [
  "ProjectContext", "TeamMember", "Problem", "Objective", "UserPersona", "Feature", "FunctionalRequirement", "NonFunctionalRequirement", "Constraint",
  "SystemInput", "ProcessingStep", "SystemOutput", "ConceptualBlock", "Assumption", "Prerequisite", "Approach", "Limitation",
  "FeasibilityFinding", "FeasibilityVerdict", "SectionNarrative", ...OWN,
];

interface Env {
  gw: ModelGateway;
}

const call = <S extends Parameters<typeof callStructured>[1]["schema"]>(env: Env, ctx: TaskContext, tier: "R" | "F", name: string, schema: S, user: string, maxOut: number, version: string) =>
  callStructured(env.gw, { tier, schemaName: name, schema, system: SYSTEM, user, maxOutputTokens: maxOut, reasoningEffort: "low", meta: taskMeta(ctx, "ATLAS", version), signal: ctx.signal, onWait: ctx.extendDeadline });

const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
const slice = (ctx: TaskContext) => buildSlice(ctx.db, ctx.job.project_id, READS);
const ctxOf = (s: Slice) => (s.ofType("ProjectContext")[0]?.payload ?? null) as ProjectContextView | null;
const inferred = (note: string, level: "low" | "medium" | "high" = "medium") => ({
  provenance: { kind: "inference" as const, excerpt_refs: [], assumption_refs: [], basis_note: note.slice(0, 300) },
  confidence: { level, justification: note.slice(0, 300) },
});
const keyOf = (k: string) => normalizeKeys(k.trim());
const known = (s: Slice, types: readonly EntityTypeName[]) => (k: string) => {
  const e = s.byKey.get(keyOf(k));
  return e && types.includes(e.type) ? e.key : null;
};

function teamBlock(s: Slice): string {
  const team = s.ofType("TeamMember").map((t) => p(t) as { name_or_role: string; skills: string[] });
  return team.length ? `Team members: ${team.map((t) => `${t.name_or_role} (${t.skills.join(", ") || "no skills listed"})`).join("; ")}` : "Team members: not described.";
}

function verdictBlock(s: Slice): string {
  const v = s.ofType("FeasibilityVerdict")[0];
  const fea = s.ofType("FeasibilityFinding").filter((f) => p(f).effect !== "supports").map((f) => `- ${p(f).dimension} ${p(f).effect}: ${String(p(f).finding).slice(0, 180)}`);
  return v
    ? `Feasibility verdict (VERITAS): ${String(p(v).verdict).replace(/_/g, " ")}. Required changes: ${(p(v).required_changes as string[]).join("; ") || "none"}.\nConcerns to design around:\n${fea.join("\n") || "none"}`
    : "No feasibility verdict.";
}

function prerequisiteBlock(s: Slice): string {
  const prq = s.ofType("Prerequisite").map((e) => `${p(e).skill} (team has it: ${p(e).team_has_it})`);
  return `Skills the project needs (COGNITO): ${prq.join("; ") || "none recorded"}`;
}

/** Earlier unconfirmed ATLAS output of these types is withdrawn before new output is written (re-runs). */
function withdraw(s: Slice, types: readonly EntityTypeName[]): Op[] {
  return s.entities
    .filter((e) => e.creator === "ATLAS" && types.includes(e.type) && (e.status === "proposed" || e.status === "stale") && e.user_edited_fields.length === 0)
    .map((e) => ({ op: "retire", id: e.key, to: "rejected", replacement: null, reason: "Replaced by a new architecture run." }));
}

const mustShould = (s: Slice) => s.ofType("FunctionalRequirement").filter((f) => p(f).priority === "must" || p(f).priority === "should");

// ---------- 1. decompose ----------

async function decompose(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  let s = await slice(ctx);
  const reqs = s.ofType("FunctionalRequirement").filter((f) => p(f).priority !== "wont");
  const user = [
    projectContextBlock(ctxOf(s)),
    teamBlock(s),
    verdictBlock(s),
    `Confirmed problem, objectives, users and requirements:\n${serializeBrief([...s.ofType("Problem"), ...s.ofType("Objective"), ...s.ofType("UserPersona"), ...reqs, ...s.ofType("NonFunctionalRequirement"), ...s.ofType("Constraint")], [], 150)}`,
    `Conceptual sketch (GENESIS): inputs, processing, outputs and blocks:\n${serializeBrief([...s.ofType("SystemInput"), ...s.ofType("ProcessingStep"), ...s.ofType("SystemOutput"), ...s.ofType("ConceptualBlock")], [], 140)}`,
    PROMPTS.decompose.task,
  ].join("\n\n");
  const r = await call(env, ctx, "R", "atlas_decompose", DecomposeOut, user, 3200, PROMPTS.decompose.version);

  const isReq = known(s, ["FunctionalRequirement", "NonFunctionalRequirement"]);
  const isBlk = known(s, ["ConceptualBlock"]);
  const refs = new RefMap(new Set(s.entities.map((e) => e.key)));
  const ops: Op[] = withdraw(s, OWN);
  const links: Op[] = [];
  let dropped = 0;
  for (const c of r.data.components) {
    const implemented = [...new Set(c.implements.map(isReq).filter((k): k is string => !!k))];
    // No component exists without a requirement it serves (contract quality check); external parts are interface-only.
    if (!c.is_external && implemented.length === 0) {
      dropped++;
      continue;
    }
    const ref = refs.add(c.id);
    const note = `ATLAS's decomposition of the confirmed requirements. ${r.data.sizing_note}`;
    ops.push({ op: "create", temp_ref: ref, type: "Component", payload: { name: c.name, kind: c.is_external ? "external_component" : c.kind, purpose: c.purpose, is_external: c.is_external }, ...inferred(note, c.confidence) });
    if (!c.is_external) {
      const statements = c.responsibilities.length ? c.responsibilities : [c.purpose.slice(0, 300)];
      for (const st of statements) ops.push({ op: "create", temp_ref: refs.add(null), type: "Responsibility", payload: { component: ref, statement: st }, ...inferred(`Responsibility of ${c.name}.`, c.confidence) });
      for (const k of implemented) links.push({ op: "link", link_type: "implements", from: ref, to: k });
    }
    for (const b of new Set(c.refines_blocks.map(isBlk).filter((k): k is string => !!k))) links.push({ op: "link", link_type: "refined_into", from: b, to: ref });
  }
  const sub = await submitInBatches(withProducedBy(ctx, PROMPTS.decompose.version, r.calls.at(-1)?.modelId), "ATLAS", [...ops, ...links]);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  await ctx.progress(1, 2, `${r.data.components.length - dropped} components${dropped ? ` (${dropped} serving no requirement left out)` : ""}`);

  // G1: every must and should requirement is implemented. One follow-up call assigns what was missed.
  s = await slice(ctx);
  const covered = new Set(s.relations.filter((x) => x.link_type === "implements").map((x) => x.to_key));
  const missing = mustShould(s).filter((f) => !covered.has(f.key));
  let assigned = 0;
  if (missing.length) {
    const isCmp = known(s, ["Component"]);
    const a = await call(env, ctx, "F", "atlas_assign", AssignOut,
      `Components:\n${componentLines(s, false).join("\n")}\n\nRequirements not implemented yet:\n${serializeBrief(missing, [], 200)}\n\n${PROMPTS.assign.task}`, 1200, PROMPTS.assign.version);
    const extra: Op[] = [];
    for (const x of a.data.assignments) {
      const fr = missing.find((f) => f.key === keyOf(x.requirement));
      const cmp = isCmp(x.component);
      if (fr && cmp && !s.byKey.get(cmp)!.payload.is_external && !extra.some((o) => o.from === cmp && o.to === fr.key)) extra.push({ op: "link", link_type: "implements", from: cmp, to: fr.key });
    }
    if (extra.length) {
      const sub2 = await submitInBatches(withProducedBy(ctx, PROMPTS.assign.version, a.calls.at(-1)?.modelId), "ATLAS", extra);
      if (!sub2.ok) return fail(describeRejection(sub2.result), false);
      assigned = new Set(extra.map((o) => o.to)).size;
    }
  }
  const left = missing.length - assigned;
  await ctx.progress(2, 2, missing.length ? `${assigned} of ${missing.length} uncovered requirements assigned${left ? ` · ${left} still uncovered` : ""}` : "every must and should requirement is implemented");
  return ok;
}

// ---------- 2. interfaces and data ----------

async function interfacesAndData(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const s = await slice(ctx);
  const base = [
    projectContextBlock(ctxOf(s)),
    `Components:\n${componentLines(s).join("\n")}`,
    `Users: ${s.ofType("UserPersona").map((u) => `[${u.key}] ${p(u).name}`).join("; ") || "none"}`,
    `Requirements:\n${serializeBrief(s.ofType("FunctionalRequirement").filter((f) => p(f).priority !== "wont"), [], 120)}`,
    `Inputs and outputs:\n${serializeBrief([...s.ofType("SystemInput"), ...s.ofType("SystemOutput")], [], 120)}`,
  ].join("\n\n");
  const ri = await call(env, ctx, "R", "atlas_interfaces", InterfacesOut, `${base}\n\n${PROMPTS.interfaces.task}`, 2800, PROMPTS.interfaces.version);
  await ctx.progress(1, 3, `${ri.data.interfaces.length} interfaces described`);
  const rd = await call(env, ctx, "R", "atlas_data", DataOut,
    `${base}\n\nInterfaces just described: ${ri.data.interfaces.map((i) => i.name).join("; ") || "none"}\n\n${PROMPTS.data.task}`, 2800, PROMPTS.data.version);

  const isCmp = known(s, ["Component"]);
  const isConsumer = known(s, ["Component", "UserPersona"]);
  const refs = new RefMap(new Set(s.entities.map((e) => e.key)));
  const ops: Op[] = withdraw(s, ["Interface", "DataEntity", "DataStore"]);
  const links: Op[] = [];
  let ifcs = 0;
  for (const i of ri.data.interfaces) {
    const provider = isCmp(i.provider);
    if (!provider) continue;
    const consumers = [...new Set(i.consumers.map(isConsumer).filter((k): k is string => !!k && k !== provider))].slice(0, 20);
    const ref = refs.add(null);
    ifcs++;
    ops.push({ op: "create", temp_ref: ref, type: "Interface", payload: { name: i.name, style: i.style, provider, consumers, operations: i.operations }, ...inferred(`Designed by ATLAS from ${provider}'s responsibilities and the requirements it implements.`) });
    for (const c of consumers) if (c.startsWith("CMP-")) links.push({ op: "link", link_type: "consumes_interface", from: c, to: ref });
  }
  for (const e of rd.data.entities) refs.add(e.id);
  for (const e of rd.data.entities) {
    const associations = e.associations
      .map((a) => ({ target: refs.resolve(a.target), cardinality: a.cardinality, description: a.description }))
      .filter((a): a is { target: string; cardinality: typeof a.cardinality; description: string | null } => !!a.target);
    ops.push({ op: "create", temp_ref: refs.resolve(e.id)!, type: "DataEntity", payload: { name: e.name, description: e.description, attributes: e.attributes, identifier: e.identifier, associations }, ...inferred("Conceptual data design by ATLAS from the requirements and inputs.") });
  }
  for (const st of rd.data.stores) {
    const ref = refs.add(null);
    const holds = refs.resolveAll(st.holds).filter((k) => k.startsWith("new:"));
    ops.push({ op: "create", temp_ref: ref, type: "DataStore", payload: { name: st.name, kind: st.kind, holds, rationale: st.rationale }, ...inferred(`ATLAS's choice of store for ${holds.length} data entities.`) });
    for (const c of new Set(st.used_by.map(isCmp).filter((k): k is string => !!k))) links.push({ op: "link", link_type: "reads_writes", from: c, to: ref });
  }
  const sub = await submitInBatches(withProducedBy(ctx, `${PROMPTS.interfaces.version}+${PROMPTS.data.version}`, rd.calls.at(-1)?.modelId), "ATLAS", [...ops, ...links]);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  await ctx.progress(3, 3, `${ifcs} interfaces · ${rd.data.entities.length} data entities · ${rd.data.stores.length} stores`);
  return ok;
}

// ---------- 3. technology and decisions ----------

async function technologyAndDecisions(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  const s = await slice(ctx);
  const research = [...s.ofType("Approach"), ...s.ofType("Limitation")];
  const user = [
    projectContextBlock(ctxOf(s)),
    teamBlock(s),
    prerequisiteBlock(s),
    verdictBlock(s),
    `Components:\n${componentLines(s, false).join("\n")}`,
    `Data:\n${dataLines(s).join("\n") || "none"}`,
    `Quality requirements and constraints:\n${serializeBrief([...s.ofType("NonFunctionalRequirement"), ...s.ofType("Constraint")], [], 150)}`,
    `Approaches and limitations found by research (ORACLE):\n${serializeBrief(research, [], 160) || "none"}`,
    PROMPTS.tech.task,
  ].join("\n\n");
  const r = await call(env, ctx, "R", "atlas_tech", TechOut, user, 3200, PROMPTS.tech.version);

  const isCon = known(s, ["Constraint"]);
  const isResearch = known(s, ["Approach", "Limitation"]);
  const isTarget = known(s, ["Component", "DataStore"]);
  const refs = new RefMap(new Set(s.entities.map((e) => e.key)));
  const ops: Op[] = withdraw(s, ["TechnologyOption", "Decision", "Criterion"]);
  const links: Op[] = [];
  const techByName = new Map<string, string>();
  for (const d of r.data.decisions) {
    const options: string[] = [];
    for (const o of d.options) {
      const name = o.name.trim().toLowerCase();
      let ref = techByName.get(name);
      if (!ref) {
        ref = refs.add(null);
        techByName.set(name, ref);
        ops.push({ op: "create", temp_ref: ref, type: "TechnologyOption", payload: { name: o.name, category: o.category, description: o.description, maturity: o.maturity, learning_cost: o.learning_cost, license: o.license }, ...inferred("A candidate ATLAS lists for a decision; learning cost judged for this team.") });
      }
      if (!options.includes(ref)) options.push(ref);
    }
    const ev = [...new Set(d.evidence.map(isResearch).filter((k): k is string => !!k))];
    const excerpts = [...new Set(ev.flatMap((k) => s.byKey.get(k)!.provenance.excerpt_refs))].slice(0, 5);
    const applies = [...new Set(d.applies_to.map(isTarget).filter((k): k is string => !!k))];
    const single = options.length === 1 ? ` Only one option: ${d.single_option_reason ?? "ATLAS found no realistic alternative."}` : "";
    const dref = refs.add(null);
    ops.push({
      op: "create", temp_ref: dref, type: "Decision",
      payload: { question: d.question, options, recommended: null, chosen: null, rationale: `${d.rationale}${single}`.slice(0, 1500), status: null, decided_by: null },
      provenance: { kind: excerpts.length ? "evidence" : "inference", excerpt_refs: excerpts, assumption_refs: [], basis_note: `Options and trade-offs by ATLAS${applies.length ? ` for ${applies.join(", ")}` : ""}${ev.length ? `; informed by ${ev.join(", ")}` : ""}.`.slice(0, 300) },
      confidence: { level: "medium", justification: "QUANTUM scores the options; the user decides at Checkpoint 3." },
    });
    for (const c of d.criteria) ops.push({ op: "create", temp_ref: refs.add(null), type: "Criterion", payload: { decision: dref, name: c.name, description: c.description, weight: null }, ...inferred(`A criterion for comparing the options of "${d.question.slice(0, 120)}".`) });
    for (const k of new Set(d.constrained_by.map(isCon).filter((k): k is string => !!k))) links.push({ op: "link", link_type: "constrained_by", from: dref, to: k });
  }
  const sub = await submitInBatches(withProducedBy(ctx, PROMPTS.tech.version, r.calls.at(-1)?.modelId), "ATLAS", [...ops, ...links]);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  await ctx.progress(1, 1, `${r.data.decisions.length} decisions · ${techByName.size} technology options`);
  return ok;
}

// ---------- 4. infrastructure and narratives ----------

async function infrastructureAndNarratives(env: Env, ctx: TaskContext): Promise<TaskOutcome> {
  let s = await slice(ctx);
  const r = await call(env, ctx, "R", "atlas_infra", InfraOut,
    [projectContextBlock(ctxOf(s)), teamBlock(s), `Components:\n${componentLines(s, false).join("\n")}`, `Data stores:\n${dataLines(s).filter((l) => l.startsWith("[DST")).join("\n") || "none"}`,
      `Quality requirements and constraints:\n${serializeBrief([...s.ofType("NonFunctionalRequirement"), ...s.ofType("Constraint")], [], 140)}`, `Decisions still open (the user chooses at Checkpoint 3):\n${decisionLines(s).join("\n")}`, PROMPTS.infra.task].join("\n\n"),
    2200, PROMPTS.infra.version);
  const isHosted = known(s, ["Component", "DataStore"]);
  const refs = new RefMap(new Set(s.entities.map((e) => e.key)));
  const ops: Op[] = withdraw(s, ["InfrastructureElement"]);
  const links: Op[] = [];
  for (const el of r.data.elements) {
    const ref = refs.add(null);
    ops.push({ op: "create", temp_ref: ref, type: "InfrastructureElement", payload: { name: el.name, kind: el.kind, description: el.description, sizing: el.sizing }, ...inferred("Infrastructure ATLAS proposes for the components and stores; sizing is a plain note, not a price.") });
    for (const h of new Set(el.hosts.map(isHosted).filter((k): k is string => !!k))) links.push({ op: "link", link_type: "hosted_on", from: h, to: ref });
  }
  const sub = await submitInBatches(withProducedBy(ctx, PROMPTS.infra.version, r.calls.at(-1)?.modelId), "ATLAS", [...ops, ...links]);
  if (!sub.ok) return fail(describeRejection(sub.result), false);
  await ctx.progress(1, 3, `${r.data.elements.length} infrastructure elements`);

  // Sections 13–15, then 18–21 (F tier, two calls to stay within the per-minute limit).
  s = await slice(ctx);
  const ctxBlock = projectContextBlock(ctxOf(s));
  const blocks = s.ofType("ConceptualBlock").map((b) => `[${b.key}] ${p(b).name} → ${out(s, b.key, "refined_into").join(", ") || "not refined"}`);
  const a = await call(env, ctx, "F", "atlas_narratives_a", NarrativesOut,
    `${ctxBlock}\n\nComponents:\n${componentLines(s).join("\n")}\n\nConceptual blocks and the components they became:\n${blocks.join("\n") || "none"}\n\nInfrastructure:\n${infrastructureLines(s).join("\n") || "none"}\n\n${PROMPTS.narrativesA.task}`,
    3000, PROMPTS.narrativesA.version);
  const b = await call(env, ctx, "F", "atlas_narratives_b", NarrativesOut,
    `${ctxBlock}\n\nDecisions:\n${decisionLines(s, { rationale: true }).join("\n") || "none"}\n\nData:\n${dataLines(s).join("\n") || "none"}\n\nInterfaces:\n${interfaceLines(s).join("\n") || "none"}\n\nInfrastructure:\n${infrastructureLines(s).join("\n") || "none"}\n\n${PROMPTS.narrativesB.task}`,
    3400, PROMPTS.narrativesB.version);
  const keys = new Set(s.entities.map((e) => e.key));
  const nar: Op[] = [];
  let k = 1;
  const sections = [...a.data.sections.filter((x) => [13, 14, 15].includes(x.section)), ...b.data.sections.filter((x) => [18, 19, 20, 21].includes(x.section))];
  for (const section of [13, 14, 15, 18, 19, 20, 21]) {
    const sec = sections.find((x) => x.section === section);
    if (!sec) continue;
    const payload = { section, text: normalizeKeys(sec.text), mentions: [...new Set(sec.mentions.map(keyOf))].filter((m) => keys.has(m)), not_applicable: false, na_justification: null, depth: "basic", gaps_note: null };
    nar.push(narrativeOp(s.ofType("SectionNarrative").find((x) => p(x).section === section), payload, `new:${k++}`, "Written from the architecture ATLAS designed."));
  }
  const sub2 = await submitInBatches(withProducedBy(ctx, `${PROMPTS.narrativesA.version}+${PROMPTS.narrativesB.version}`, b.calls.at(-1)?.modelId), "ATLAS", nar);
  if (!sub2.ok) return fail(describeRejection(sub2.result), false);
  await ctx.progress(3, 3, `sections ${nar.map((o) => (o.payload as { section: number }).section).join(", ") || "none"} written`);
  return ok;
}

export function atlasHandlers(gw: ModelGateway): HandlerRegistry {
  const env: Env = { gw };
  const h = (fn: (env: Env, ctx: TaskContext) => Promise<TaskOutcome>) => ({ version: ATLAS_VERSION, run: (ctx: TaskContext) => guarded(() => fn(env, ctx)) });
  return {
    "ATLAS.decompose": h(decompose),
    "ATLAS.interfaces_and_data": h(interfacesAndData),
    "ATLAS.technology_and_decisions": h(technologyAndDecisions),
    "ATLAS.infrastructure_and_narratives": h(infrastructureAndNarratives),
  };
}
