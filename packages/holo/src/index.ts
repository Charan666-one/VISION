/**
 * HOLO, the render service (Engine Contracts 11): draws what the Project Model contains, exactly.
 * Deterministic code, no model calls (ADR-010). Entities become a diagram specification; the
 * specification becomes Mermaid text and a table with the same rows, so the diagram and its
 * accessible equivalent can never disagree (D9). Every node and edge maps to an entity key.
 * HOLO writes nothing to the Project Model.
 */

/** The smallest view of an entity HOLO needs. */
export interface HoloEntity {
  key: string;
  type: string;
  payload: Record<string, unknown>;
}
/** A live relation (link or materialised reference). */
export interface HoloRelation {
  link_type: string;
  from_key: string;
  to_key: string;
}

export type NodeShape = "box" | "rounded" | "cylinder" | "person" | "external" | "hexagon";

export interface DiagramNode {
  /** The entity key: every node maps to an entity. */
  id: string;
  label: string;
  /** A short type label shown in the table and under the name. */
  kind: string;
  shape: NodeShape;
  /** The grouping used when a diagram is split (Engine Contracts 11: over 40 nodes). */
  group: string | null;
}
export interface DiagramEdge {
  from: string;
  to: string;
  label: string;
  /** The entity or relation this edge draws: an entity key (DEP-…, DFL-…) or "<link_type>". */
  source: string;
  dashed: boolean;
}
export interface DiagramSpec {
  id: string;
  title: string;
  /** What the diagram shows, in one sentence (also its accessible description). */
  description: string;
  direction: "LR" | "TB";
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  /** For an entity-relationship diagram: attributes per node. */
  attributes?: Record<string, { name: string; type: string; key: boolean }[]>;
  er?: boolean;
}

export const MAX_NODES = 40;

const byKey = (es: readonly HoloEntity[]) => new Map(es.map((e) => [e.key, e]));
const numeric = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
const name = (e: HoloEntity | undefined, fallback: string) => String(e?.payload.name ?? e?.payload.title ?? fallback);
/** Edges between the same two nodes, drawn the same way, become one edge naming all of them. */
function mergeEdges(edges: DiagramEdge[]): DiagramEdge[] {
  const out = new Map<string, DiagramEdge>();
  for (const e of edges) {
    const k = `${e.from}|${e.to}|${e.dashed}`;
    const prev = out.get(k);
    if (!prev) out.set(k, { ...e });
    else {
      if (!prev.label.split(", ").includes(e.label)) prev.label = `${prev.label}, ${e.label}`;
      if (!prev.source.split(", ").includes(e.source)) prev.source = `${prev.source}, ${e.source}`;
    }
  }
  return [...out.values()];
}
/** More than two personas are drawn as one "Users" node, so the diagram stays readable; the table keeps the keys. */
export const USERS = "users";

const sortSpec = (s: DiagramSpec): DiagramSpec => ({
  ...s,
  nodes: [...s.nodes].sort((a, b) => numeric(a.id, b.id)),
  edges: [...s.edges].sort((a, b) => numeric(a.from, b.from) || numeric(a.to, b.to) || a.label.localeCompare(b.label)),
});

/** §13: components, the people who use them, and where they run. Edges are interfaces (provider → consumer) and hosting. */
export function architectureDiagram(entities: readonly HoloEntity[], relations: readonly HoloRelation[]): DiagramSpec {
  const map = byKey(entities);
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  const has = new Set<string>();
  const add = (n: DiagramNode) => {
    if (!has.has(n.id)) {
      has.add(n.id);
      nodes.push(n);
    }
  };
  for (const c of entities.filter((e) => e.type === "Component")) {
    const external = c.payload.is_external === true;
    add({ id: c.key, label: name(c, c.key), kind: external ? "external" : String(c.payload.kind ?? "component").replace(/_/g, " "), shape: external ? "external" : "box", group: external ? "External" : "System" });
  }
  const personas = entities.filter((e) => e.type === "UserPersona");
  const collapse = personas.length > 2;
  for (const i of entities.filter((e) => e.type === "Interface")) {
    const provider = String(i.payload.provider);
    if (!has.has(provider)) continue;
    for (const consumer of (i.payload.consumers as string[]) ?? []) {
      const c = map.get(consumer);
      if (!c) continue;
      let from = consumer;
      if (c.type === "UserPersona") {
        if (collapse) {
          from = USERS;
          add({ id: USERS, label: `Users (${personas.length})`, kind: `users: ${personas.map((x) => x.key).join(", ")}`, shape: "person", group: "Users" });
        } else add({ id: c.key, label: name(c, c.key), kind: "user", shape: "person", group: "Users" });
      }
      if (!has.has(from)) continue;
      // Draw the direction of use: the consumer calls the provider.
      edges.push({ from, to: provider, label: name(i, i.key), source: i.key, dashed: false });
    }
  }
  const stores = entities.filter((e) => e.type === "DataStore");
  for (const s of stores) add({ id: s.key, label: name(s, s.key), kind: `${String(s.payload.kind ?? "store").replace(/_/g, " ")} store`, shape: "cylinder", group: "Data" });
  for (const r of relations.filter((r) => r.link_type === "reads_writes" && has.has(r.from_key) && has.has(r.to_key))) {
    edges.push({ from: r.from_key, to: r.to_key, label: "reads and writes", source: "reads_writes", dashed: false });
  }
  for (const inf of entities.filter((e) => e.type === "InfrastructureElement")) {
    const hosted = relations.filter((r) => r.link_type === "hosted_on" && r.to_key === inf.key && has.has(r.from_key));
    if (!hosted.length) continue;
    add({ id: inf.key, label: name(inf, inf.key), kind: String(inf.payload.kind ?? "infrastructure").replace(/_/g, " "), shape: "hexagon", group: "Infrastructure" });
    for (const r of hosted) edges.push({ from: r.from_key, to: inf.key, label: "runs on", source: "hosted_on", dashed: true });
  }
  return sortSpec({ id: "architecture", title: "System architecture", description: "Components, the people who use them, the data stores they keep and where they run; arrows point from the part that uses an interface to the part that provides it.", direction: "LR", nodes, edges: mergeEdges(edges) });
}

/** §16: dependencies between components and on infrastructure. */
export function dependencyDiagram(entities: readonly HoloEntity[]): DiagramSpec {
  const map = byKey(entities);
  const deps = entities.filter((e) => e.type === "Dependency");
  const keys = [...new Set(deps.flatMap((d) => [String(d.payload.from), String(d.payload.to)]))].filter((k) => map.has(k));
  const nodes: DiagramNode[] = keys.map((k) => {
    const e = map.get(k)!;
    const infra = e.type === "InfrastructureElement";
    return { id: k, label: name(e, k), kind: infra ? "infrastructure" : e.payload.is_external ? "external" : "component", shape: infra ? "hexagon" : e.payload.is_external ? "external" : "box", group: infra ? "Infrastructure" : "Components" };
  });
  const edges: DiagramEdge[] = deps
    .filter((d) => map.has(String(d.payload.from)) && map.has(String(d.payload.to)))
    .map((d) => ({ from: String(d.payload.from), to: String(d.payload.to), label: String(d.payload.kind), source: d.key, dashed: d.payload.strength === "soft" }));
  return sortSpec({ id: "dependencies", title: "Dependency graph", description: "What each part depends on; solid arrows are hard dependencies, dashed arrows soft ones.", direction: "LR", nodes, edges: mergeEdges(edges) });
}

/** §17: how data moves between users, components and stores. */
export function dataFlowDiagram(entities: readonly HoloEntity[]): DiagramSpec {
  const map = byKey(entities);
  const flows = entities.filter((e) => e.type === "DataFlow");
  const keys = [...new Set(flows.flatMap((f) => [String(f.payload.from), String(f.payload.to)]))].filter((k) => map.has(k));
  const nodes: DiagramNode[] = keys.map((k) => {
    const e = map.get(k)!;
    const shape: NodeShape = e.type === "UserPersona" ? "person" : e.type === "DataStore" ? "cylinder" : e.payload.is_external ? "external" : "box";
    return { id: k, label: name(e, k), kind: e.type === "UserPersona" ? "user" : e.type === "DataStore" ? "data store" : "component", shape, group: e.type === "UserPersona" ? "Users" : e.type === "DataStore" ? "Data" : "Components" };
  });
  const edges: DiagramEdge[] = flows
    .filter((f) => map.has(String(f.payload.from)) && map.has(String(f.payload.to)))
    .map((f) => {
      const carries = ((f.payload.carries as string[]) ?? []).map((k) => name(map.get(k), k));
      return { from: String(f.payload.from), to: String(f.payload.to), label: `${carries.join(", ") || "data"}${f.payload.sensitive ? " (sensitive)" : ""}`, source: f.key, dashed: false };
    });
  return sortSpec({ id: "data-flows", title: "Data flows", description: "How data moves between users, components and data stores; each arrow names the data it carries.", direction: "LR", nodes, edges: mergeEdges(edges) });
}

/** §19: data entities, their attributes and associations. */
export function dataModelDiagram(entities: readonly HoloEntity[]): DiagramSpec {
  const den = entities.filter((e) => e.type === "DataEntity");
  const known = new Set(den.map((d) => d.key));
  const nodes: DiagramNode[] = den.map((d) => ({ id: d.key, label: name(d, d.key), kind: "data entity", shape: "box", group: "Data" }));
  const attributes: DiagramSpec["attributes"] = {};
  const edges: DiagramEdge[] = [];
  for (const d of den) {
    const ids = (d.payload.identifier as string[]) ?? [];
    attributes[d.key] = ((d.payload.attributes as { name: string; type: string }[]) ?? []).map((a) => ({ name: a.name, type: a.type, key: ids.includes(a.name) }));
    for (const a of (d.payload.associations as { target: string; cardinality: string; description?: string | null }[]) ?? []) {
      if (!known.has(a.target)) continue;
      edges.push({ from: d.key, to: a.target, label: a.cardinality.replace(/_/g, " "), source: `${d.key}.associations`, dashed: false });
    }
  }
  return sortSpec({ id: "data-model", title: "Data model", description: "The data entities, their attributes (◆ marks the attributes that identify a record) and how they relate.", direction: "LR", nodes, edges, attributes, er: true });
}

/** Splits a diagram over MAX_NODES by group, with an overview of the groups on top (Engine Contracts 11). */
export function split(spec: DiagramSpec): DiagramSpec[] {
  if (spec.nodes.length <= MAX_NODES) return [spec];
  const groups = [...new Set(spec.nodes.map((n) => n.group ?? "Other"))].sort();
  const groupOf = new Map(spec.nodes.map((n) => [n.id, n.group ?? "Other"]));
  const counts = new Map<string, number>();
  for (const e of spec.edges) {
    const a = groupOf.get(e.from)!;
    const b = groupOf.get(e.to)!;
    if (a !== b) counts.set(`${a}|${b}`, (counts.get(`${a}|${b}`) ?? 0) + 1);
  }
  const overview: DiagramSpec = {
    id: `${spec.id}-overview`, title: `${spec.title} · overview`, description: `The groups of "${spec.title}" and how many connections run between them.`, direction: spec.direction,
    nodes: groups.map((g) => ({ id: `group:${g}`, label: `${g} (${spec.nodes.filter((n) => (n.group ?? "Other") === g).length})`, kind: "group", shape: "rounded", group: null })),
    edges: [...counts].map(([k, n]) => {
      const [a, b] = k.split("|") as [string, string];
      return { from: `group:${a}`, to: `group:${b}`, label: `${n}`, source: "group", dashed: false };
    }),
  };
  const parts = groups.map((g) => {
    const ids = new Set(spec.nodes.filter((n) => (n.group ?? "Other") === g).map((n) => n.id));
    return { ...spec, id: `${spec.id}-${g.toLowerCase().replace(/\W+/g, "-")}`, title: `${spec.title} · ${g}`, nodes: spec.nodes.filter((n) => ids.has(n.id)), edges: spec.edges.filter((e) => ids.has(e.from) && ids.has(e.to)) };
  });
  return [overview, ...parts];
}

// ---------------------------------------------------------------- Mermaid

const mid = (key: string) => key.replace(/[^A-Za-z0-9_]/g, "_");
/** Mermaid labels: quotes and markup characters are replaced, never interpreted. */
const text = (s: string) => s.replace(/["`<>{}|#;\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

const SHAPE: Record<NodeShape, (id: string, label: string) => string> = {
  box: (id, l) => `${id}["${l}"]`,
  rounded: (id, l) => `${id}("${l}")`,
  cylinder: (id, l) => `${id}[("${l}")]`,
  person: (id, l) => `${id}(["${l}"])`,
  external: (id, l) => `${id}[["${l}"]]`,
  hexagon: (id, l) => `${id}{{"${l}"}}`,
};

/** The specification as Mermaid text. The same version always gives the same text. */
export function toMermaid(spec: DiagramSpec): string {
  if (spec.er) {
    const lines = ["erDiagram"];
    for (const n of spec.nodes) {
      lines.push(`  ${mid(n.id)}["${text(n.label)}"] {`);
      for (const a of spec.attributes?.[n.id] ?? []) lines.push(`    ${mid(a.type) || "text"} ${mid(a.name)}${a.key ? " PK" : ""}`);
      lines.push("  }");
    }
    const CARD: Record<string, string> = { "one to one": "||--||", "one to many": "||--o{", "many to many": "}o--o{" };
    for (const e of spec.edges) lines.push(`  ${mid(e.from)} ${CARD[e.label] ?? "||--o{"} ${mid(e.to)} : "${text(e.label)}"`);
    return lines.join("\n");
  }
  const lines = [`flowchart ${spec.direction}`];
  for (const n of spec.nodes) lines.push(`  ${SHAPE[n.shape](mid(n.id), `${text(n.label)}`)}`);
  for (const e of spec.edges) lines.push(`  ${mid(e.from)} ${e.dashed ? "-.->" : "-->"}${e.label ? `|"${text(e.label)}"|` : ""} ${mid(e.to)}`);
  const cls: Record<NodeShape, string> = { box: "part", rounded: "group", cylinder: "store", person: "person", external: "external", hexagon: "infra" };
  const used = [...new Set(spec.nodes.map((n) => n.shape))];
  for (const s of used) lines.push(`  class ${spec.nodes.filter((n) => n.shape === s).map((n) => mid(n.id)).join(",")} ${cls[s]}`);
  return lines.join("\n");
}

/** The table equivalent of a diagram: one row per edge, plus nodes that have none (D9). */
export function toTable(spec: DiagramSpec): { columns: string[]; rows: string[][] } {
  const label = new Map(spec.nodes.map((n) => [n.id, `${n.label} (${n.id})`]));
  const rows = spec.edges.map((e) => [label.get(e.from) ?? e.from, e.label, label.get(e.to) ?? e.to, e.source]);
  const linked = new Set(spec.edges.flatMap((e) => [e.from, e.to]));
  for (const n of spec.nodes) if (!linked.has(n.id)) rows.push([label.get(n.id)!, "—", "—", n.kind]);
  return { columns: ["From", "Relation", "To", "Source"], rows };
}

/** Every diagram HOLO draws for the architecture area, in blueprint order, each split if too large. */
export function architectureDiagrams(entities: readonly HoloEntity[], relations: readonly HoloRelation[]): DiagramSpec[] {
  return [architectureDiagram(entities, relations), dependencyDiagram(entities), dataFlowDiagram(entities), dataModelDiagram(entities)]
    .filter((d) => d.nodes.length > 0)
    .flatMap(split);
}

export * from "./document";
export { assemble, available, range } from "./assemble";
export { documentHtml, proseHtml } from "./html";
export { documentMarkdown, imagePath } from "./markdown";
