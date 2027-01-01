import {
  ARTEFACT_LABEL,
  MARK_LABEL,
  MARK_SYMBOL,
  NEVER_NA,
  PARTS,
  SECTION_TITLES,
  TEMPLATE_VERSION,
  type Block,
  type BlueprintDocument,
  type BlueprintInput,
  type DocEntity,
  type Entry,
  type Mark,
  type Part,
  type Reference,
  type Row,
  type Section,
  type Table,
  type TemplateCheck,
} from "./document";
import { architectureDiagram, dataFlowDiagram, dataModelDiagram, dependencyDiagram, split, toMermaid, toTable, type DiagramSpec } from "./index";

/**
 * The Blueprint Assembler (Architecture 4.5; Blueprint Template Sections 1–8). Pure and
 * deterministic: the same input always gives the same document. It writes no prose of its own:
 * every string is an entity field, a narrative entity, or a fixed template string.
 */

type P = Record<string, unknown>;
type R = { low: number; likely: number; high: number; unit?: string };

const numeric = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const dash = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const words = (v: string) => v.replace(/_/g, " ");
const cap = (v: string) => (v ? v[0]!.toUpperCase() + v.slice(1) : v);
const list = (xs: readonly string[]) => (xs.length ? xs.join(", ") : "—");
export const pert = (r: R) => Math.round((r.low + 4 * r.likely + r.high) / 6);
const unitOf = (r: R, fallback: string) => {
  const u = (r.unit ?? fallback).replace(/^hours?$/, "h").replace(/^hours\/week$/, "h/week");
  return u;
};
/** Template 2.3: every estimate is a range, "310–520 h (likely 400 h)". */
export const range = (r: R | null | undefined, fallback = "h") => (r ? `${r.low}–${r.high} ${unitOf(r, fallback)} (likely ${r.likely} ${unitOf(r, fallback)})` : "—");
const money = (r: R | null | undefined) => {
  if (!r) return "—";
  const cur = (r.unit ?? "USD").split("/")[0]!.trim().toUpperCase() || "USD";
  return r.high === 0 ? `${cur} 0` : `${cur} ${r.low}–${r.high} (likely ${r.likely})`;
};
const LONG_DATE = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return `${d.getUTCDate()} ${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

export function assemble(input: BlueprintInput): BlueprintDocument {
  const live = input.entities.filter((e) => e.status !== "rejected" && e.status !== "superseded");
  const byKey = new Map(live.map((e) => [e.key, e]));
  const of = (t: string) => live.filter((e) => e.type === t).sort((a, b) => numeric(a.key, b.key));
  const rels = input.relations;
  const out = (from: string, lt: string) => rels.filter((r) => r.from_key === from && r.link_type === lt).map((r) => r.to_key).sort(numeric);
  const into = (to: string, lt: string) => rels.filter((r) => r.to_key === to && r.link_type === lt).map((r) => r.from_key).sort(numeric);
  const nameOf = (k: unknown) => {
    const e = byKey.get(s(k));
    if (!e) return s(k);
    const x = e.payload;
    return s(x.name ?? x.title ?? x.skill ?? x.term ?? x.statement ?? x.question ?? x.description ?? e.key);
  };
  const named = (ks: readonly string[]) => list(ks.map((k) => `${nameOf(k)} (${k})`));
  const ctxE = of("ProjectContext")[0];
  const ctx: P = ctxE?.payload ?? {};
  const narrative = (n: number) => of("SectionNarrative").find((x) => x.payload.section === n);

  // Provenance marks (template 2.2): confirmed by the user, stated by the user, uncertain, or inferred.
  const openAbout = new Set(of("OpenQuestion").filter((q) => q.payload.state === "open").flatMap((q) => (q.payload.about as string[]) ?? []));
  const mark = (e: DocEntity): Mark =>
    e.status === "confirmed" ? "confirmed" : e.provenance.kind === "user_stated" ? "user" : e.confidence.level === "low" || openAbout.has(e.key) ? "uncertain" : "inferred";

  // Citations, numbered in order of first citation (template 5.2).
  const refNo = new Map<string, number>();
  const cite = (excerpts: readonly (string | null | undefined)[]): number[] => {
    const ns: number[] = [];
    for (const x of excerpts) {
      const ex = x ? byKey.get(x) : undefined;
      const src = ex ? s(ex.payload.source) : null;
      if (!src || !byKey.has(src)) continue;
      if (!refNo.has(src)) refNo.set(src, refNo.size + 1);
      ns.push(refNo.get(src)!);
    }
    return [...new Set(ns)].sort((a, b) => a - b);
  };
  const citesOf = (e: DocEntity) => cite(e.provenance.excerpt_refs);
  const row = (e: DocEntity | null, cells: unknown[], extra: Partial<Row> = {}): Row => ({
    key: e?.key ?? null, mark: e ? mark(e) : null, cites: e ? citesOf(e) : [], cells: cells.map(dash), ...extra,
  });

  // Tables and figures are numbered per section (template 2.1).
  let cur = 0;
  let tables = 0;
  let figures = 0;
  const table = (caption: string, columns: string[], rows: Row[], artefact = false): Table => ({ kind: "table", id: `Table ${cur}.${++tables}`, caption, columns, rows, artefact });
  const diagram = (spec: DiagramSpec): Block[] =>
    split(spec).map((d) => {
      const t = toTable(d);
      const id = `Figure ${cur}.${++figures}`;
      return { kind: "diagram", id, caption: d.title, description: d.description, mermaid: toMermaid(d), table: { kind: "table", id: `${id} (table)`, caption: `${d.title}, as a table`, columns: t.columns, rows: t.rows.map((r) => ({ key: null, mark: null, cites: [], cells: r })) } };
    });
  const entries = (items: Entry[]): Block => ({ kind: "entries", items });
  const entry = (e: DocEntity, title: string, fields: [string, unknown][]): Entry => ({
    key: e.key, title, mark: mark(e), cites: citesOf(e), fields: fields.filter(([, v]) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)).map(([label, v]) => ({ label, value: Array.isArray(v) ? v.join("; ") : s(v) })),
  });
  const effortOf = (k: string) => {
    const e = of("Estimate").find((x) => x.payload.subject === k && x.payload.quantity === "effort_hours");
    return e ? (e.payload.range as R) : null;
  };
  const estimateOf = (k: string, q: string) => of("Estimate").find((x) => x.payload.subject === k && x.payload.quantity === q);

  const builders: Record<number, () => Block[]> = {
    1: () => {
      const v = of("FeasibilityVerdict")[0];
      const ctxEffort = ctxE ? effortOf(ctxE.key) : null;
      const hpw = ctx.hours_per_week as R | null;
      const blocks: Block[] = [
        table("Project DNA", ["Field", "Value"], [
          ["Name", ctx.name], ["One-line description", ctx.one_line], ["Project types", ((ctx.project_types as string[]) ?? []).map(words).join(", ")],
          ["Purpose", ctx.purpose], ["Deadline", ctx.deadline], ["Team size", ctx.team_size], ["Skill level", ctx.skill_level],
          ["Hours per week", hpw ? range(hpw, "h/week") : null], ["Monthly budget", ctx.monthly_budget ? money(ctx.monthly_budget as R) : null],
        ].map(([k, val]) => row(ctxE ?? null, [k, val]))),
        { kind: "figures", items: [
          { label: "Requirements", value: String(of("FunctionalRequirement").length + of("NonFunctionalRequirement").length) },
          { label: "Components", value: String(of("Component").filter((c) => !c.payload.is_external).length) },
          { label: "Sources", value: String(of("Source").length) },
          { label: "Risks", value: String(of("Risk").length) },
          { label: "Effort", value: range(ctxEffort) },
        ] },
      ];
      if (v) blocks.push({ kind: "callout", type: "verdict", text: `Feasibility verdict: ${cap(words(s(v.payload.verdict)))} · confidence ${v.confidence.level} · see §12` });
      blocks.push(...diagram(systemDiagram(live)));
      return blocks;
    },
    2: () => [entries(of("Problem").map((e) => entry(e, s(e.payload.statement).slice(0, 120), [["Statement", e.payload.statement], ["Who is affected", e.payload.affected_users], ["Current workarounds", e.payload.current_workarounds], ["Impact", e.payload.impact]])))],
    3: () => {
      const rows: Row[] = [];
      for (const o of of("Objective")) {
        rows.push(row(o, [o.key, o.payload.statement, o.payload.priority, "", "", ""]));
        for (const k of out(o.key, "measured_by")) {
          const oc = byKey.get(k);
          if (oc) rows.push(row(oc, [`  ${oc.key}`, oc.payload.description, "", oc.payload.indicator, oc.payload.target, oc.payload.timeframe]));
        }
      }
      return [table("Objectives and their outcomes", ["Key", "Statement", "Priority", "Indicator", "Target", "Timeframe"], rows)];
    },
    4: () => {
      const per = of("UserPersona").sort((a, b) => Number(b.payload.is_primary === true) - Number(a.payload.is_primary === true) || numeric(a.key, b.key));
      return [
        entries(per.map((e) => entry(e, `${s(e.payload.name)}${e.payload.is_primary ? " (primary)" : ""}`, [["Description", e.payload.description], ["Goals", e.payload.goals], ["Pain points", e.payload.pain_points], ["Technical proficiency", e.payload.technical_proficiency]]))),
        table("Requirements served per persona", ["Persona", "Requirements", "Keys"], per.map((e) => {
          const frs = into(e.key, "serves");
          return row(e, [`${s(e.payload.name)} (${e.key})`, frs.length, list(frs)]);
        })),
      ];
    },
    5: () => {
      const frs = of("FunctionalRequirement");
      const count = (pr: string) => frs.filter((f) => f.payload.priority === pr).length;
      const blocks: Block[] = [{ kind: "figures", items: ["must", "should", "could", "wont"].map((pr) => ({ label: pr === "wont" ? "Won't" : cap(pr), value: String(count(pr)) })) }];
      const frRow = (f: DocEntity) => row(f, [f.key, f.payload.statement, f.payload.priority, list(out(f.key, "serves")), ((f.payload.acceptance_criteria as string[]) ?? []).join("; ")]);
      const cols = ["Key", "Statement", "Priority", "Personas", "Acceptance criteria"];
      const inScope = frs.filter((f) => f.payload.priority !== "wont");
      for (const feat of of("Feature")) {
        const mine = inScope.filter((f) => out(f.key, "part_of").includes(feat.key));
        if (mine.length) blocks.push(table(`${s(feat.payload.name)} (${feat.key})`, cols, mine.map(frRow)));
      }
      const loose = inScope.filter((f) => !out(f.key, "part_of").length);
      if (loose.length) blocks.push(table("Requirements not grouped under a feature", cols, loose.map(frRow)));
      const wont = frs.filter((f) => f.payload.priority === "wont");
      blocks.push({ kind: "subheading", number: "5.1", title: "Explicitly out of scope" });
      blocks.push(wont.length ? { kind: "bullets", items: wont.map((f) => `${f.key}: ${s(f.payload.statement)}`) } : { kind: "paragraph", text: "No requirement is marked won't." });
      return blocks;
    },
    6: () => {
      const nfr = of("NonFunctionalRequirement");
      const cats = ["performance", "scalability", "availability", "security", "privacy", "usability", "accessibility", "maintainability", "portability", "cost", "compliance"];
      const missing = cats.filter((c) => !nfr.some((n) => n.payload.category === c));
      return [
        table("Non-functional requirements by category", ["Category", "Key", "Statement", "Metric", "Target", "Priority"],
          [...nfr].sort((a, b) => cats.indexOf(s(a.payload.category)) - cats.indexOf(s(b.payload.category)) || numeric(a.key, b.key)).map((n) => row(n, [n.payload.category, n.key, n.payload.statement, n.payload.metric, n.payload.target, n.payload.priority]))),
        { kind: "subheading", number: "6.1", title: "Categories considered without requirements" },
        missing.length ? { kind: "bullets", items: missing.map((c) => `${cap(c)}: no requirement was recorded for this category.`) } : { kind: "paragraph", text: "Every category has at least one requirement." },
      ];
    },
    7: () => {
      const order = ["basic", "intermediate", "advanced"];
      return [
        table("Concepts, in order of difficulty", ["Key", "Concept", "Explanation", "Why it matters here", "Difficulty", "Needed by"],
          [...of("Concept")].sort((a, b) => order.indexOf(s(a.payload.difficulty)) - order.indexOf(s(b.payload.difficulty)) || numeric(a.key, b.key))
            .map((c) => row(c, [c.key, c.payload.name, c.payload.explanation, c.payload.why_it_matters, c.payload.difficulty, list(into(c.key, "requires_knowledge"))]))),
        { kind: "paragraph", text: "Terms used in this blueprint are defined in Appendix C (Glossary)." },
      ];
    },
    8: () => {
      const prq = of("Prerequisite");
      const rows = prq.map((q) => {
        const res = (q.payload.resources as { title: string; excerpt_ref: string | null }[]) ?? [];
        const ns = cite(res.map((r) => r.excerpt_ref));
        return row(q, [q.key, q.payload.skill, q.payload.required_level, q.payload.team_has_it, range(q.payload.learning_effort as R | null), res.map((r) => r.title).join("; ")], { cites: [...new Set([...citesOf(q), ...ns])].sort((a, b) => a - b) });
      });
      const efforts = prq.map((q) => q.payload.learning_effort as R | null).filter((r): r is R => !!r);
      const unknown = prq.filter((q) => q.payload.team_has_it === "unknown");
      const blocks: Block[] = [table("Knowledge prerequisites", ["Key", "Skill", "Required level", "Team has it", "Learning effort", "Resources"], rows)];
      const members = of("TeamMember");
      if (members.length) blocks.push(table("Skills per team member", ["Team member", "Skills"], members.map((m) => row(m, [m.payload.name_or_role, ((m.payload.skills as string[]) ?? []).join(", ")]))));
      blocks.push({ kind: "subheading", number: "8.1", title: "Skill-gap summary" });
      blocks.push({ kind: "paragraph", text: `Total learning effort: ${efforts.length ? `${efforts.reduce((a, r) => a + r.low, 0)}–${efforts.reduce((a, r) => a + r.high, 0)} h (likely ${efforts.reduce((a, r) => a + r.likely, 0)} h)` : "not estimated"}. Skills whose team level is unknown: ${unknown.length ? unknown.map((q) => `${s(q.payload.skill)} (${q.key})`).join("; ") : "none"}.` });
      return blocks;
    },
    9: () => {
      const cov = of("ResearchCoverage");
      const blocks: Block[] = [{ kind: "paragraph", text: `Research current as of ${researchAsOf ?? "—"}. Sources used: ${of("Source").length}.` }];
      blocks.push(table("Research coverage", ["Category", "Queries", "Results", "Searched", "Status"], cov.map((c) => row(c, [words(s(c.payload.category)), ((c.payload.queries as string[]) ?? []).join("; "), c.payload.no_evidence_found ? "no evidence found" : c.payload.result_count, s(c.payload.searched_at).slice(0, 10), `${c.payload.status}${c.payload.failure_note ? `: ${s(c.payload.failure_note)}` : ""}`]))));
      for (const kind of ["academic", "open_source", "commercial"]) {
        const exs = of("ExistingSolution").filter((e) => e.payload.kind === kind);
        if (exs.length) blocks.push(table(`Existing solutions: ${words(kind)}`, ["Key", "Name", "Description", "Overlap", "Strengths", "Weaknesses"], exs.map((e) => row(e, [e.key, e.payload.name, e.payload.description, e.payload.overlap, ((e.payload.strengths as string[]) ?? []).join("; "), ((e.payload.weaknesses as string[]) ?? []).join("; ")]))));
      }
      const apr = of("Approach");
      if (apr.length) blocks.push(table("Approaches", ["Key", "Name", "Description", "Typical use", "Pros", "Cons"], apr.map((a) => row(a, [a.key, a.payload.name, a.payload.description, a.payload.typical_use, ((a.payload.pros as string[]) ?? []).join("; "), ((a.payload.cons as string[]) ?? []).join("; ")]))));
      const lim = of("Limitation");
      if (lim.length) blocks.push(table("Limitations", ["Key", "Limitation", "Applies to"], lim.map((l) => row(l, [l.key, l.payload.statement, `${nameOf(l.payload.applies_to)} (${s(l.payload.applies_to)})`]))));
      const dst = of("Dataset");
      if (dst.length) blocks.push(table("Datasets found", ["Key", "Name", "Access", "Modality", "Size", "License"], dst.map((d) => row(d, [d.key, d.payload.name, words(s(d.payload.access)), d.payload.modality, d.payload.size, d.payload.license]))));
      const bsl = of("Baseline");
      if (bsl.length) blocks.push(table("Baselines", ["Key", "Baseline", "Details"], bsl.map((b) => row(b, [b.key, nameOf(b.key), JSON.stringify(b.payload).slice(0, 300)]))));
      return blocks;
    },
    10: () => [table("Differentiation points", ["Key", "Point", "Strength", "Compared with"], of("DifferentiationPoint").map((d) => row(d, [d.key, d.payload.statement, d.payload.strength, named((d.payload.compared_to as string[]) ?? [])])))],
    11: () => {
      const origin: Record<string, string> = { user_let_vision_assume: "user let VISION assume", inferred_by_genesis: "inferred", inferred_by_engine: "inferred" };
      return [
        table("Assumptions", ["Key", "Assumption", "Origin", "Status", "Impact if wrong", "Validation note"], of("Assumption").map((a) => row(a, [a.key, a.payload.statement, origin[s(a.payload.origin)] ?? a.payload.origin, a.payload.status, a.payload.impact_if_wrong, a.payload.validation_note]))),
        table("Constraints", ["Key", "Category", "Constraint", "Hard or soft"], of("Constraint").map((c) => row(c, [c.key, c.payload.category, c.payload.statement, c.payload.hard ? "hard" : "soft"]))),
      ];
    },
    12: () => {
      const v = of("FeasibilityVerdict")[0];
      const blocks: Block[] = [];
      if (v) {
        blocks.push({ kind: "callout", type: "verdict", text: `Feasibility verdict: ${cap(words(s(v.payload.verdict)))} · confidence ${v.confidence.level}` });
        blocks.push(entries([entry(v, "Verdict", [["Reasoning", v.payload.reasoning], ["Required changes", v.payload.required_changes]])]));
      }
      const dims = ["technical", "data", "skill", "time", "cost", "legal_ethical"];
      blocks.push(table("Findings by dimension", ["Key", "Dimension", "Finding", "Effect"], [...of("FeasibilityFinding")].sort((a, b) => dims.indexOf(s(a.payload.dimension)) - dims.indexOf(s(b.payload.dimension)) || numeric(a.key, b.key)).map((f) => row(f, [f.key, words(s(f.payload.dimension)), f.payload.finding, f.payload.effect]))));
      const eff = ctxE ? effortOf(ctxE.key) : null;
      const cap_ = available(ctx, input.generatedAt);
      blocks.push({ kind: "subheading", number: "12.1", title: "Time fit" });
      blocks.push({ kind: "paragraph", text: `Effort needed: ${range(eff)}. Time available before the deadline: ${cap_ ? `${cap_.low}–${cap_.high} h (likely ${cap_.likely} h) over ${cap_.weeks} weeks` : "not known (no deadline or weekly hours)"}.` });
      return blocks;
    },
    13: () => {
      const blocks: Block[] = diagram(architectureDiagram(live, rels));
      const cbl = of("ConceptualBlock");
      if (cbl.length) blocks.push(table("From sketch to architecture", ["Sketch block", "Role", "Became"], cbl.map((b) => row(b, [`${s(b.payload.name)} (${b.key})`, b.payload.role, named(out(b.key, "refined_into"))]))));
      return blocks;
    },
    14: () => [table("Components", ["Key", "Name", "Kind", "Purpose", "Implements", "External"], of("Component").map((c) => row(c, [c.key, c.payload.name, words(s(c.payload.kind)), c.payload.purpose, list(out(c.key, "implements")), c.payload.is_external ? "yes" : "no"])))],
    15: () => [entries(of("Component").map((c) => entry(c, `${s(c.payload.name)}`, [
      ["Responsibilities", of("Responsibility").filter((r) => r.payload.component === c.key).map((r) => s(r.payload.statement))],
      ["Provides", of("Interface").filter((i) => i.payload.provider === c.key).map((i) => `${s(i.payload.name)} (${i.key})`)],
      ["Consumes", out(c.key, "consumes_interface").map((k) => `${nameOf(k)} (${k})`)],
      ["Data stores", out(c.key, "reads_writes").map((k) => `${nameOf(k)} (${k})`)],
    ])))],
    16: () => {
      const deps = of("Dependency");
      const cycles = findCycles(deps.filter((d) => d.payload.strength === "hard").map((d) => [s(d.payload.from), s(d.payload.to)] as [string, string]));
      return [
        ...diagram(dependencyDiagram(live)),
        table("Dependencies", ["Key", "From", "To", "Kind", "Strength", "Rationale"], deps.map((d) => row(d, [d.key, `${nameOf(d.payload.from)} (${s(d.payload.from)})`, `${nameOf(d.payload.to)} (${s(d.payload.to)})`, d.payload.kind, d.payload.strength, d.payload.rationale]))),
        { kind: "subheading", number: "16.1", title: "Cycles" },
        cycles.length ? { kind: "bullets", items: cycles.map((c) => `${c.join(" → ")} → ${c[0]}: see §28 for how it is resolved.`) } : { kind: "paragraph", text: "No cycles among the hard dependencies." },
      ];
    },
    17: () => {
      const flows = of("DataFlow");
      const sensitive = flows.filter((f) => f.payload.sensitive === true);
      return [
        ...diagram(dataFlowDiagram(live)),
        table("Data flows", ["Key", "From", "To", "Data carried", "Trigger", "Frequency", "Sensitive"], flows.map((f) => row(f, [f.key, nameOf(f.payload.from), nameOf(f.payload.to), list(((f.payload.carries as string[]) ?? []).map(nameOf)), f.payload.trigger, f.payload.frequency, f.payload.sensitive ? "yes" : "no"], { highlight: f.payload.sensitive === true }))),
        { kind: "subheading", number: "17.1", title: "Sensitive flows" },
        sensitive.length ? { kind: "bullets", items: sensitive.map((f) => `${f.key}: ${s(f.payload.description)} Related risks are in §23.`) } : { kind: "paragraph", text: "No data flow is marked sensitive." },
      ];
    },
    18: () => {
      const blocks: Block[] = [table("Technology summary", ["Key", "Technology", "Category", "Maturity", "Learning cost", "License", "Used by"], of("TechnologyOption").map((t) => row(t, [t.key, t.payload.name, t.payload.category, t.payload.maturity, t.payload.learning_cost, t.payload.license, list(into(t.key, "uses_technology"))])))];
      let n = 0;
      for (const d of of("Decision")) blocks.push({ kind: "subheading", number: `18.${++n}`, title: `${s(d.payload.question)} (${d.key})` }, ...decisionBlocks(d));
      return blocks;
    },
    19: () => {
      const den = of("DataEntity");
      const blocks: Block[] = [{ kind: "subheading", number: "19.1", title: "Application data" }];
      if (den.length) {
        blocks.push(...diagram(dataModelDiagram(live)));
        blocks.push({ kind: "callout", type: "artefact", text: ARTEFACT_LABEL });
        for (const d of den) {
          const ids = (d.payload.identifier as string[]) ?? [];
          blocks.push(table(`${s(d.payload.name)} (${d.key}): attributes`, ["Attribute", "Type", "Required", "Identifier", "Description"], ((d.payload.attributes as P[]) ?? []).map((a) => row(null, [a.name, a.type, a.required ? "yes" : "no", ids.includes(s(a.name)) ? "yes" : "", a.description])), true));
        }
      } else blocks.push({ kind: "paragraph", text: "No data entities were designed." });
      const dst = of("DataStore");
      if (dst.length) blocks.push(table("Data stores", ["Key", "Store", "Kind", "Holds", "Rationale"], dst.map((x) => row(x, [x.key, x.payload.name, x.payload.kind, list(((x.payload.holds as string[]) ?? []).map(nameOf)), x.payload.rationale]))));
      blocks.push({ kind: "subheading", number: "19.2", title: "ML data" });
      const ml = ((ctx.enabled_packs as string[]) ?? []).includes("ml_data");
      const dsets = of("Dataset");
      if (!ml) blocks.push({ kind: "callout", type: "na", text: "Not applicable: the project has no machine-learning component (the ML pack is not enabled)." });
      else if (dsets.length) blocks.push(table("Datasets", ["Key", "Name", "Access", "Modality", "Size", "License", "Labelling", "Bias notes"], dsets.map((x) => row(x, [x.key, x.payload.name, words(s(x.payload.access)), x.payload.modality, x.payload.size, x.payload.license, x.payload.labeling_needed ? range(x.payload.labeling_effort as R | null) : "not needed", x.payload.bias_notes]))));
      else blocks.push({ kind: "paragraph", text: "No datasets are recorded yet." });
      return blocks;
    },
    20: () => {
      const ifc = of("Interface");
      if (!ifc.length) return [{ kind: "paragraph", text: "No interfaces were designed." }];
      const blocks: Block[] = [{ kind: "callout", type: "artefact", text: ARTEFACT_LABEL }];
      let n = 0;
      for (const i of ifc) {
        blocks.push({ kind: "subheading", number: `20.${++n}`, title: `${s(i.payload.name)} (${i.key})` });
        blocks.push({ kind: "paragraph", text: `Style: ${words(s(i.payload.style))}. Provided by ${nameOf(i.payload.provider)} (${s(i.payload.provider)}); used by ${named((i.payload.consumers as string[]) ?? [])}.` });
        blocks.push(table(`${s(i.payload.name)}: operations`, ["Operation", "Purpose", "Inputs", "Outputs", "Errors"], ((i.payload.operations as P[]) ?? []).map((o) => row(null, [o.name, o.purpose, o.inputs, o.outputs, o.errors])), true));
      }
      return blocks;
    },
    21: () => {
      const inf = of("InfrastructureElement");
      const blocks: Block[] = [table("Infrastructure", ["Key", "Element", "Kind", "Description", "Sizing", "Monthly cost", "Hosts"], inf.map((x) => {
        const c = estimateOf(x.key, "monthly_cost");
        return row(x, [x.key, x.payload.name, words(s(x.payload.kind)), x.payload.description, x.payload.sizing, c ? money(c.payload.range as R) : null, list(into(x.key, "hosted_on"))]);
      }))];
      blocks.push(...diagram(deploymentDiagram(live, rels)));
      return blocks;
    },
    22: () => {
      const cmp = of("Component").filter((c) => !c.payload.is_external);
      const blocks: Block[] = [table("Effort per component", ["Key", "Component", "Optimistic", "Likely", "Pessimistic", "Expected (PERT)", "Method"], cmp.map((c) => {
        const e = estimateOf(c.key, "effort_hours");
        const r = e ? (e.payload.range as R) : null;
        return row(e ?? c, [c.key, c.payload.name, r ? `${r.low} h` : null, r ? `${r.likely} h` : null, r ? `${r.high} h` : null, r ? `${pert(r)} h` : null, e ? words(s(e.payload.method)) : null]);
      }))];
      const total = ctxE ? estimateOf(ctxE.key, "effort_hours") : undefined;
      const capH = available(ctx, input.generatedAt);
      blocks.push({ kind: "figures", items: [
        { label: "Total effort", value: total ? range(total.payload.range as R) : "—" },
        { label: "Expected (PERT)", value: total ? `${pert(total.payload.range as R)} h` : "—" },
        { label: "Hours available before the deadline", value: capH ? `${capH.low}–${capH.high} h` : "—" },
      ] });
      const costs = (q: string, title: string) => {
        const es = of("Estimate").filter((e) => e.payload.quantity === q);
        blocks.push(table(title, ["Key", "For", "Range", "Method", "Notes"], es.map((e) => row(e, [e.key, `${nameOf(e.payload.subject)} (${s(e.payload.subject)})`, money(e.payload.range as R), words(s(e.payload.method)), e.payload.notes]))));
      };
      costs("monthly_cost", "Monthly cost");
      costs("one_time_cost", "One-time cost");
      const asm = [...new Set(of("Estimate").flatMap((e) => e.provenance.assumption_refs))].sort(numeric);
      blocks.push({ kind: "subheading", number: "22.1", title: "Assumptions behind the figures" });
      blocks.push(asm.length ? { kind: "bullets", items: asm.map((k) => `${k}: ${nameOf(k)}`) } : { kind: "paragraph", text: "The estimates name no assumptions." });
      return blocks;
    },
    23: () => {
      const risks = [...of("Risk")].sort((a, b) => Number(b.payload.score ?? 0) - Number(a.payload.score ?? 0) || numeric(a.key, b.key));
      const grid: Row[] = [5, 4, 3, 2, 1].map((imp) => ({ key: null, mark: null, cites: [], cells: [`Impact ${imp}`, ...[1, 2, 3, 4, 5].map((lik) => risks.filter((r) => r.payload.impact === imp && r.payload.likelihood === lik).map((r) => r.key).join(", ") || "·")] }));
      return [
        table("Risk matrix (likelihood × impact)", ["", "Likelihood 1", "2", "3", "4", "5"], grid),
        table("Risks, highest score first", ["Key", "Risk", "Category", "Likelihood", "Impact", "Score", "Mitigation", "Contingency", "Affects"], risks.map((r) => row(r, [r.key, r.payload.statement, words(s(r.payload.category)), r.payload.likelihood, r.payload.impact, r.payload.score, r.payload.mitigation, r.payload.contingency, list(out(r.key, "affects"))], { highlight: Number(r.payload.score ?? 0) >= 15 }))),
      ];
    },
    24: () => {
      const vars = of("ArchitectureVariant");
      const imr = (k: string) => of("ImpactReport").find((x) => x.payload.subject === k);
      if (!vars.length) return [{ kind: "paragraph", text: "EVOLVE proposed no alternative architecture." }];
      return [
        table("The chosen architecture against each alternative", ["Alternative", "Effort change", "Score changes", "Risks to re-check", "Your decision"], vars.map((v) => {
          const r = imr(v.key)?.payload;
          const sc = (r?.score_changes as P[] | undefined) ?? [];
          return row(v, [`${s(v.payload.name)} (${v.key})`, r?.effort_delta ? deltaRange(r.effort_delta as R) : "not computed", sc.map((c) => `${s(c.decision)}: ${nameOf(c.from)} ${s(c.from_total)} → ${nameOf(c.to)} ${s(c.to_total)}`).join("; ") || "—", ((r?.risk_changes as P[] | undefined) ?? []).map((c) => s(c.risk ?? "")).filter(Boolean).join(", ") || "—", v.payload.decision_state]);
        })),
        entries(vars.map((v) => entry(v, s(v.payload.name), [["Description", v.payload.description], ["Tradeoffs", v.payload.tradeoffs], ["Impact", imr(v.key)?.payload.summary ?? imr(v.key)?.payload.basis_note], ["Your decision", v.payload.decision_state]]))),
      ];
    },
    25: () => {
      const blocks: Block[] = [];
      const imr = (k: string) => of("ImpactReport").find((x) => x.payload.subject === k);
      for (const [scope, title] of [["must_for_deadline", "Must for the deadline"], ["stretch", "Stretch"], ["future_work", "Future work"]] as const) {
        const enh = of("Enhancement").filter((e) => e.payload.scope === scope);
        if (enh.length) blocks.push(table(title, ["Key", "Enhancement", "Category", "Description", "Effort (EVOLVE's estimate)", "Impact", "Your decision"], enh.map((e) => row(e, [e.key, e.payload.title, e.payload.category, e.payload.description, range(e.payload.effort_hours as R), imr(e.key)?.payload.summary ?? imr(e.key)?.payload.basis_note, e.payload.decision_state]))));
      }
      if (!blocks.length) blocks.push({ kind: "paragraph", text: "EVOLVE proposed no enhancements." });
      return blocks;
    },
    26: () => {
      const mls = [...of("Milestone")].sort((a, b) => Number(a.payload.sequence) - Number(b.payload.sequence));
      const wps = of("WorkPackage");
      const sum = (ks: string[]) => {
        const rs = ks.map(effortOf);
        return rs.every(Boolean) && rs.length ? { low: rs.reduce((a, r) => a + r!.low, 0), likely: rs.reduce((a, r) => a + r!.likely, 0), high: rs.reduce((a, r) => a + r!.high, 0) } : null;
      };
      return [
        ...diagram(timelineDiagram(mls, wps, rels)),
        table("Milestones and work packages", ["Milestone", "Goal", "Target date", "Demonstrable", "Work package", "Builds", "Effort", "Assignee"], mls.flatMap((m) => {
          const mine = wps.filter((w) => w.payload.milestone === m.key);
          const head = row(m, [`${s(m.payload.sequence)}. ${s(m.payload.name)} (${m.key})`, m.payload.goal, m.payload.target_date, m.payload.demonstrable ? "yes" : "no", "", "", "", ""]);
          return [head, ...mine.map((w) => row(w, ["", "", "", "", `${s(w.payload.name)} (${w.key})`, list((w.payload.covers as string[]) ?? []), range(sum((w.payload.covers as string[]) ?? [])), w.payload.assignee ? nameOf(w.payload.assignee) : null]))];
        })),
      ];
    },
    27: () => {
      const levels = ["unit", "integration", "system", "acceptance", "performance", "security", "usability", "ml_evaluation"];
      const blocks: Block[] = [table("Test strategy by level", ["Key", "Level", "What is tested", "Method", "Passes when", "Verifies"], [...of("TestStrategyItem")].sort((a, b) => levels.indexOf(s(a.payload.level)) - levels.indexOf(s(b.payload.level)) || numeric(a.key, b.key)).map((t) => row(t, [t.key, words(s(t.payload.level)), t.payload.description, t.payload.method, t.payload.exit_criterion, list(out(t.key, "verifies"))])))];
      const met = of("Metric");
      const exp = of("ExperimentPlan");
      if (met.length || exp.length) blocks.push({ kind: "paragraph", text: "ML evaluation: designed, not run (D8)." });
      return blocks;
    },
    28: () => [],
  };

  // A decision in full (§18 and Appendix B).
  function decisionBlocks(d: DocEntity): Block[] {
    const crit = of("Criterion").filter((c) => c.payload.decision === d.key);
    const opts = ((d.payload.options as string[]) ?? []);
    const score = (o: string, c: string) => of("Score").find((x) => x.payload.decision === d.key && x.payload.option === o && x.payload.criterion === c);
    const total = (o: string) => (crit.length && crit.every((c) => typeof c.payload.weight === "number" && score(o, c.key)) ? Math.round(crit.reduce((a, c) => a + Number(c.payload.weight) * Number(score(o, c.key)!.payload.value), 0) * 100) / 100 : null);
    const by: Record<string, string> = { accepted_recommendation: "you accepted the recommendation", user_choice: "your choice", user_override: "you overrode the recommendation" };
    const blocks: Block[] = [entries([entry(d, s(d.payload.question), [
      ["Options", opts.map((o) => `${nameOf(o)} (${o})`)], ["Recommended", d.payload.recommended ? `${nameOf(d.payload.recommended)} (${s(d.payload.recommended)})` : null],
      ["Chosen", d.payload.chosen ? `${nameOf(d.payload.chosen)} (${s(d.payload.chosen)})` : "not decided"], ["Decided by", d.payload.decided_by ? by[s(d.payload.decided_by)] : null], ["Rationale", d.payload.rationale],
    ])])];
    if (crit.length) {
      blocks.push(table(`${d.key}: score matrix`, ["Option", ...crit.map((c) => `${s(c.payload.name)}${typeof c.payload.weight === "number" ? ` (×${c.payload.weight})` : ""}`), "Weighted total"],
        opts.map((o) => ({ key: null, mark: null, cites: [], cells: [`${nameOf(o)} (${o})`, ...crit.map((c) => dash(score(o, c.key)?.payload.value)), dash(total(o))], highlight: o === d.payload.chosen }))));
    }
    if (d.payload.decided_by === "user_override" && d.payload.recommended) {
      const risks = of("Risk").filter((r) => out(r.key, "affects").includes(d.key)).map((r) => r.key);
      blocks.push({ kind: "callout", type: "override", text: `You chose ${nameOf(d.payload.chosen)} over the recommended ${nameOf(d.payload.recommended)}${risks.length ? `; the resulting risk is ${risks.join(", ")}` : ""}.` });
    }
    return blocks;
  }

  const researchAsOf = of("ResearchCoverage").map((c) => s(c.payload.searched_at).slice(0, 10)).sort().at(-1) ?? null;

  // Sections, in order.
  const sections = new Map<number, Section>();
  for (let n = 1; n <= 28; n++) {
    cur = n;
    tables = 0;
    figures = 0;
    const nar = narrative(n);
    const na = nar?.payload.not_applicable === true ? s(nar.payload.na_justification) || "" : null;
    const blocks: Block[] = [];
    if (na !== null) blocks.push({ kind: "callout", type: "na", text: `Not applicable: ${na || "no justification given"}` });
    else {
      const body = builders[n]!();
      const text: Block[] = nar ? [{ kind: "narrative", key: nar.key, mark: mark(nar), text: s(nar.payload.text) }] : [];
      // §3 puts its narrative after the table (template 4); every other section starts with it.
      blocks.push(...(n === 3 ? [...body, ...text] : [...text, ...body]));
    }
    const depth = (nar?.payload.depth as Section["depth"]) ?? null;
    const gaps = (nar?.payload.gaps_note as string | null) ?? null;
    if (depth === "basic" || gaps) blocks.push({ kind: "callout", type: "gap", text: `This section is at basic depth (D13).${gaps ? ` Missing: ${gaps} (listed in §28).` : ""}` });
    if (!nar) blocks.push({ kind: "callout", type: "gap", text: "This section has no narrative yet (listed in §28)." });
    sections.set(n, { number: n, title: SECTION_TITLES[n]!, na, depth, gaps, blocks });
  }

  // References (template 5.2): every cited source, in order of first citation; IEEE style.
  const references: Reference[] = [...refNo.entries()].sort((a, b) => a[1] - b[1]).map(([key, n]) => ({ n, key, text: ieee(byKey.get(key)!), url: s(byKey.get(key)!.payload.url) || null }));

  // Appendices (template 5.3).
  cur = 0;
  const appendix = (letter: "A" | "B" | "C" | "D" | "E", title: string, build: () => Block[]) => {
    tables = 0;
    figures = 0;
    return { letter, title, blocks: build() };
  };
  const frsMS = of("FunctionalRequirement").filter((f) => f.payload.priority === "must" || f.payload.priority === "should");
  const appendices = [
    appendix("A", "Traceability matrix", () => [table("Objective → requirement → component → interface → test", ["Objective", "Requirement", "Priority", "Components", "Interfaces", "Tests"], frsMS.map((f) => {
      const cmps = into(f.key, "implements");
      const ifcs = [...new Set(cmps.flatMap((c) => [...of("Interface").filter((i) => i.payload.provider === c).map((i) => i.key), ...out(c, "consumes_interface")]))].sort(numeric);
      return row(f, [list(out(f.key, "derives_from")), f.key, f.payload.priority, list(cmps), list(ifcs), list(into(f.key, "verifies"))]);
    }))]),
    appendix("B", "Decision records", () => {
      const cp3 = input.decisions.filter((d) => d.checkpoint === "CP3").at(-1);
      return of("Decision").flatMap((d, i) => [{ kind: "subheading", number: `B.${i + 1}`, title: `${s(d.payload.question)} (${d.key})` } as Block, ...decisionBlocks(d),
        { kind: "paragraph", text: d.payload.chosen && cp3 ? `Decided at Checkpoint 3 on ${cp3.decidedAt.slice(0, 10)}.` : "Not decided." } as Block]);
    }),
    appendix("C", "Glossary", () => [table("Glossary", ["Term", "Definition"], [...of("GlossaryTerm")].sort((a, b) => s(a.payload.term).localeCompare(s(b.payload.term))).map((g) => row(g, [g.payload.term, g.payload.definition])))]),
    appendix("D", "Checkpoint decision log", () => [table("Checkpoint decisions", ["Checkpoint", "Decision", "Date", "Differs from VISION's recommendation", "Model version"], input.decisions.map((d) => ({ key: null, mark: null, cites: [], cells: [d.checkpoint.replace("CP", "Checkpoint "), words(d.decision), d.decidedAt.slice(0, 10), d.differs ? "yes" : "no", String(d.projectVersion)] })))]),
    appendix("E", "Method and provenance statement", () => {
      const shown = live.filter((e) => !["SectionNarrative", "OpenQuestion", "Idea", "Score", "Criterion"].includes(e.type));
      const count = (m: Mark) => shown.filter((e) => mark(e) === m).length;
      const engines = [...new Set(live.map((e) => e.produced_by.actor).filter((a) => /^[A-Z]+ \d/.test(a)))].sort();
      return [
        { kind: "paragraph", text: "This blueprint was produced by PROJECT VISION, an engineering planning tool. Language models proposed the understanding, research summaries, validation, architecture, estimates and prose; deterministic code checked every proposal, computed the scores, totals, dates, coverage and diagrams, and assembled this document. You reviewed and decided at four checkpoints. VISION plans; it does not build the project (D6)." },
        { kind: "figures", items: [
          { label: MARK_LABEL.user, value: String(count("user")) }, { label: MARK_LABEL.inferred, value: String(count("inferred")) },
          { label: MARK_LABEL.confirmed, value: String(count("confirmed")) }, { label: MARK_LABEL.uncertain, value: String(count("uncertain")) },
          { label: "Evidence-backed", value: String(shown.filter((e) => citesOf(e).length).length) },
        ] },
        { kind: "paragraph", text: `Engines: ${engines.join(", ") || "—"}. Research current as of ${researchAsOf ?? "—"}.` },
        table("Models and prompt versions used", ["Engine", "Tier", "Model", "Prompt version", "Calls"], input.modelUse.map((u) => ({ key: null, mark: null, cites: [], cells: [u.engine, u.tier, u.modelId, u.promptVersion, String(u.calls)] }))),
        { kind: "paragraph", text: "This statement is part of every export and cannot be removed (D23)." },
      ];
    }),
  ];

  // Template checks (template 8). A failure becomes a Gap callout and a §28 entry; it never blocks export.
  const allBlocks = [...[...sections.values()].flatMap((x) => x.blocks), ...appendices.flatMap((a) => a.blocks)];
  const checks: TemplateCheck[] = [];
  const check = (id: TemplateCheck["id"], rule: string, failures: string[], section: number | null) => checks.push({ id, rule, ok: !failures.length, detail: failures.length ? failures.join("; ") : "passes", section });
  const oqAbout = new Set(of("OpenQuestion").flatMap((q) => (q.payload.about as string[]) ?? []));
  check("C1", "Every must Objective has at least one Outcome", of("Objective").filter((o) => o.payload.priority === "must" && !out(o.key, "measured_by").length && !oqAbout.has(o.key)).map((o) => `${o.key} has no outcome`), 3);
  check("C2", "Every FR has at least one acceptance criterion", of("FunctionalRequirement").filter((f) => !((f.payload.acceptance_criteria as string[]) ?? []).length).map((f) => `${f.key} has no acceptance criterion`), 5);
  check("C3", "Every NFR category without a requirement is named in §6", sections.get(6)!.na === null && !sections.get(6)!.blocks.some((b) => b.kind === "subheading" && b.number === "6.1") ? ["§6 does not list the categories without requirements"] : [], 6);
  check("C4", "Every N/A section has a justification; no never-N/A section is N/A", [...sections.values()].flatMap((x) => (x.na === null ? [] : [...(x.na ? [] : [`§${x.number} is N/A without a justification`]), ...(NEVER_NA.includes(x.number) ? [`§${x.number} may never be N/A`] : [])])), null);
  check("C5", "Every diagram has its table equivalent from the same spec", allBlocks.filter((b) => b.kind === "diagram" && !b.table.rows.length).map((b) => `${(b as { id: string }).id} has an empty table`), null);
  const cited = new Set(allBlocks.flatMap((b) => (b.kind === "table" ? b.rows.flatMap((r) => r.cites) : b.kind === "entries" ? b.items.flatMap((i) => i.cites) : [])));
  check("C6", "Every citation resolves to a reference, and every reference is cited", [...[...cited].filter((n) => !references.some((r) => r.n === n)).map((n) => `[${n}] has no reference`), ...references.filter((r) => !cited.has(r.n)).map((r) => `[${r.n}] is not cited`)], null);
  const unlabelled: string[] = [];
  for (const x of [...sections.values()]) {
    let labelled = false;
    for (const b of x.blocks) {
      if (b.kind === "callout" && b.type === "artefact") labelled = true;
      if (b.kind === "subheading") labelled = labelled && x.number === 20;
      if (b.kind === "table" && b.artefact && !labelled) unlabelled.push(`${b.id} in §${x.number}`);
    }
  }
  check("C7", "Every code-shaped block carries the design-artefact label", unlabelled, null);
  const s26 = narrative(26);
  check("C8", "§26 contains the deadline-fit statement", s26 && /Deadline fit:|Fits with|Exceeds the deadline|deadline fit cannot be checked/.test(s(s26.payload.text)) ? [] : ["§26 has no deadline-fit statement"], 26);
  checks.push({ id: "C9", rule: "The executive summary contains nothing absent from the full blueprint", ok: true, detail: "no executive summary in this version (only the full blueprint is rendered)", section: null });

  for (const c of checks.filter((c) => !c.ok && c.section)) sections.get(c.section!)!.blocks.push({ kind: "callout", type: "gap", text: `Template check ${c.id} failed: ${c.detail} (listed in §28).` });
  const s28 = sections.get(28)!;
  s28.blocks.push({ kind: "subheading", number: "28.1", title: "Template checks" });
  s28.blocks.push({ kind: "bullets", items: checks.map((c) => `${c.id} ${c.ok ? "passes" : "fails"}: ${c.rule}${c.ok ? "" : `. ${c.detail}`}`) });

  const parts: Part[] = PARTS.map((p) => ({ number: p.number, title: p.title, sections: p.sections.map((n) => sections.get(n)!) }));
  const date = input.generatedAt.slice(0, 10);
  return {
    template: TEMPLATE_VERSION,
    variant: "full",
    meta: {
      title: s(ctx.name) || input.project.title,
      oneLine: (ctx.one_line as string | null) ?? null,
      author: input.project.owner,
      date,
      blueprintVersion: `${input.renderNumber}`,
      modelVersion: input.project.version,
      generatedAt: input.generatedAt,
      researchAsOf,
      quality: { passed: input.gates.passed.length, acknowledged: input.gates.acknowledged.length, failed: input.gates.failed.length },
    },
    howToRead: howToRead(),
    parts,
    references,
    appendices,
    checks,
    counts: {
      sections: 28,
      requirements: of("FunctionalRequirement").length + of("NonFunctionalRequirement").length,
      components: of("Component").length,
      risks: of("Risk").length,
      references: references.length,
    },
  };
}

/** "How to read this blueprint" (template 5.1): fixed template strings. */
function howToRead(): Block[] {
  return [
    { kind: "paragraph", text: "This blueprint is a plan, not an implementation. VISION designs the solution; it does not build it. Interfaces, schemas and formulas in it are design artefacts, labelled as such, and not for direct execution (D6)." },
    { kind: "table", id: "Legend", caption: "Provenance marks", columns: ["Mark", "Meaning"], rows: ([
      ["user", "User-provided: stated by you"], ["inferred", "AI-inferred: reasoned by VISION from other facts"],
      ["confirmed", "User-confirmed: reviewed and confirmed by you at a checkpoint"], ["uncertain", "Uncertain: low confidence, or an open question is about it"],
    ] as [Mark, string][]).map(([m, t]): Row => ({ key: null, mark: null, cites: [], cells: [`${MARK_SYMBOL[m]} (${m})`, t] })).concat([{ key: null, mark: null, cites: [], cells: ["[n]", "Evidence: backed by a retrieved source excerpt; n is the reference number"] }]) },
    { kind: "bullets", items: [
      "Entity keys such as FR-012 or CMP-004 name each item; they stay the same across every section, appendix and format, so you can cross-reference them.",
      "Callouts mark the feasibility verdict, design artefacts, gaps (sections at basic depth, listed in §28), sections that are not applicable, and decisions where you overrode VISION's recommendation.",
      "Every estimate is a range, with the most likely value in brackets.",
    ] },
  ];
}

function ieee(src: DocEntity): string {
  const p = src.payload;
  const authors = ((p.authors as string[]) ?? []);
  const who = authors.length > 6 ? `${authors.slice(0, 6).join(", ")}, et al.` : authors.join(", ");
  const bits = [who, `"${s(p.title)},"`, p.venue ? `${s(p.venue)},` : null, p.year ? `${p.year}.` : null,
    p.doi ? `doi: ${s(p.doi)}.` : null, p.arxiv_id ? `arXiv: ${s(p.arxiv_id)}.` : null,
    `[Online]. Available: ${s(p.url)} (retrieved ${s(p.retrieved_at).slice(0, 10)}).`].filter(Boolean);
  return bits.join(" ").replace(/^, /, "");
}

const deltaRange = (r: R) => {
  const sg = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  return `${sg(r.low)} to ${sg(r.high)} h (likely ${sg(r.likely)} h)`;
};

/** Hours available before the deadline (the same arithmetic as VERITAS and QUANTUM use). */
export function available(ctx: P, generatedAt: string): { low: number; likely: number; high: number; weeks: number } | null {
  const h = ctx.hours_per_week as R | null;
  if (!ctx.deadline || !h) return null;
  const today = new Date(generatedAt);
  const days = (Date.parse(`${s(ctx.deadline)}T00:00:00Z`) - Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) / 86_400_000;
  const weeks = Math.max(0, days / 7);
  const n = Math.max(1, Number(ctx.team_size ?? 1));
  const r = (x: number) => Math.round(x * weeks * n);
  return { low: r(h.low), likely: r(h.likely), high: r(h.high), weeks: Math.round(weeks * 10) / 10 };
}

function findCycles(edges: [string, string][]): string[][] {
  const adj = new Map<string, string[]>();
  for (const [a, b] of edges) adj.set(a, [...(adj.get(a) ?? []), b]);
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const on = new Set<string>();
  const out: string[][] = [];
  let i = 0;
  const visit = (v: string) => {
    index.set(v, i);
    low.set(v, i++);
    stack.push(v);
    on.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
    }
    if (low.get(v) === index.get(v)) {
      const comp: string[] = [];
      let w: string;
      do { w = stack.pop()!; on.delete(w); comp.push(w); } while (w !== v);
      if (comp.length > 1) out.push(comp.sort(numeric));
    }
  };
  for (const v of [...adj.keys()].sort(numeric)) if (!index.has(v)) visit(v);
  return out;
}

/** §1 "System at a glance": inputs → processing → outputs. */
function systemDiagram(es: readonly DocEntity[]): DiagramSpec {
  const sin = es.filter((e) => e.type === "SystemInput");
  const prc = es.filter((e) => e.type === "ProcessingStep");
  const sout = es.filter((e) => e.type === "SystemOutput");
  const nodes = [
    ...sin.map((e) => ({ id: e.key, label: s(e.payload.name), kind: "input", shape: "rounded" as const, group: "Inputs" })),
    ...prc.map((e) => ({ id: e.key, label: s(e.payload.name), kind: e.payload.uses_ml ? "processing (ML)" : "processing", shape: "box" as const, group: "Processing" })),
    ...sout.map((e) => ({ id: e.key, label: s(e.payload.name), kind: "output", shape: "rounded" as const, group: "Outputs" })),
  ];
  const known = new Set(nodes.map((n) => n.id));
  const edges = prc.flatMap((p) => [
    ...((p.payload.consumes as string[]) ?? []).filter((k) => known.has(k)).map((k) => ({ from: k, to: p.key, label: "feeds", source: p.key, dashed: false })),
    ...((p.payload.produces as string[]) ?? []).filter((k) => known.has(k)).map((k) => ({ from: p.key, to: k, label: "produces", source: p.key, dashed: false })),
  ]);
  return { id: "system", title: "System at a glance", description: "What goes in, how it is processed, and what comes out.", direction: "LR", nodes: [...nodes].sort((a, b) => numeric(a.id, b.id)), edges };
}

/** §21 deployment: what runs on each piece of infrastructure. */
function deploymentDiagram(es: readonly DocEntity[], rels: BlueprintInput["relations"]): DiagramSpec {
  const map = new Map(es.map((e) => [e.key, e]));
  const hosted = rels.filter((r) => r.link_type === "hosted_on" && map.has(r.from_key) && map.has(r.to_key));
  const keys = [...new Set(hosted.flatMap((r) => [r.from_key, r.to_key]))].sort(numeric);
  const nodes = keys.map((k) => {
    const e = map.get(k)!;
    const inf = e.type === "InfrastructureElement";
    return { id: k, label: s(e.payload.name), kind: inf ? words(s(e.payload.kind)) : e.type === "DataStore" ? "data store" : "component", shape: (inf ? "hexagon" : e.type === "DataStore" ? "cylinder" : "box") as "hexagon" | "cylinder" | "box", group: inf ? "Infrastructure" : "System" };
  });
  return { id: "deployment", title: "Deployment", description: "Which component or data store runs on which piece of infrastructure.", direction: "LR", nodes, edges: hosted.map((r) => ({ from: r.from_key, to: r.to_key, label: "runs on", source: "hosted_on", dashed: true })) };
}

/** §26 timeline: milestones in order, their work packages, and the build order. */
function timelineDiagram(mls: DocEntity[], wps: DocEntity[], rels: BlueprintInput["relations"]): DiagramSpec {
  const nodes = [
    ...mls.map((m) => ({ id: m.key, label: `${s(m.payload.sequence)}. ${s(m.payload.name)}${m.payload.target_date ? ` · ${s(m.payload.target_date)}` : ""}${m.payload.demonstrable ? " · demo" : ""}`, kind: "milestone", shape: "rounded" as const, group: "Milestones" })),
    ...wps.map((w) => ({ id: w.key, label: s(w.payload.name), kind: "work package", shape: "box" as const, group: "Work packages" })),
  ];
  const known = new Set(nodes.map((n) => n.id));
  const edges = [
    ...mls.slice(1).map((m, i) => ({ from: mls[i]!.key, to: m.key, label: "then", source: "sequence", dashed: false })),
    ...wps.filter((w) => known.has(s(w.payload.milestone))).map((w) => ({ from: w.key, to: s(w.payload.milestone), label: "delivers", source: w.key, dashed: true })),
    ...rels.filter((r) => r.link_type === "precedes" && known.has(r.from_key) && known.has(r.to_key)).map((r) => ({ from: r.from_key, to: r.to_key, label: "before", source: "precedes", dashed: false })),
  ];
  return { id: "timeline", title: "Roadmap timeline", description: "Milestones in order, the work packages that deliver each, and which work package must finish before another starts.", direction: "LR", nodes, edges };
}
