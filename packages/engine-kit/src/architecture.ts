import type { StoredEntity } from "@vision/core";
import type { Slice } from "./slice";

/**
 * Compact, readable views of the architecture for prompts (ATLAS, NEXUS, QUANTUM). One line per
 * item with its key, so a model can cite keys; links are folded into the line they belong to.
 */

const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
const cut = (s: unknown, n: number) => {
  const t = String(s ?? "");
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

export function out(slice: Slice, from: string, link: string): string[] {
  return slice.relations.filter((r) => r.from_key === from && r.link_type === link).map((r) => r.to_key);
}
export function into(slice: Slice, to: string, link: string): string[] {
  return slice.relations.filter((r) => r.to_key === to && r.link_type === link).map((r) => r.from_key);
}

export function componentLines(slice: Slice, withResponsibilities = true): string[] {
  return slice.ofType("Component").map((c) => {
    const x = p(c);
    const rsp = slice.ofType("Responsibility").filter((r) => p(r).component === c.key).map((r) => cut(p(r).statement, 140));
    const impl = out(slice, c.key, "implements");
    const host = out(slice, c.key, "hosted_on");
    return `[${c.key}] ${x.name} (${String(x.kind).replace(/_/g, " ")}${x.is_external ? ", external" : ""}): ${cut(x.purpose, 200)}` +
      (withResponsibilities && rsp.length ? ` Responsibilities: ${rsp.join("; ")}.` : "") +
      (impl.length ? ` Implements ${impl.join(", ")}.` : "") +
      (host.length ? ` Runs on ${host.join(", ")}.` : "");
  });
}

export function interfaceLines(slice: Slice, withOperations = true): string[] {
  return slice.ofType("Interface").map((i) => {
    const x = p(i) as { name: string; style: string; provider: string; consumers: string[]; operations: { name: string; purpose: string }[] };
    return `[${i.key}] ${x.name} (${x.style}) provided by ${x.provider}${x.consumers.length ? `, used by ${x.consumers.join(", ")}` : ""}` +
      (withOperations ? `. Operations: ${x.operations.map((o) => `${o.name} (${cut(o.purpose, 90)})`).join("; ")}` : "");
  });
}

export function dataLines(slice: Slice): string[] {
  const ents = slice.ofType("DataEntity").map((d) => {
    const x = p(d) as { name: string; description: string; attributes: { name: string; type: string }[]; associations: { target: string; cardinality: string }[] };
    return `[${d.key}] ${x.name}: ${cut(x.description, 140)} Attributes: ${x.attributes.map((a) => `${a.name} (${a.type})`).join(", ")}` +
      (x.associations.length ? `. Associations: ${x.associations.map((a) => `${a.cardinality.replace(/_/g, " ")} ${a.target}`).join(", ")}` : "");
  });
  const stores = slice.ofType("DataStore").map((s) => {
    const x = p(s) as { name: string; kind: string; holds: string[]; rationale: string };
    const used = into(slice, s.key, "reads_writes");
    return `[${s.key}] ${x.name} (${x.kind} store) holds ${x.holds.join(", ") || "nothing yet"}${used.length ? `; read and written by ${used.join(", ")}` : ""}. ${cut(x.rationale, 160)}`;
  });
  return [...ents, ...stores];
}

export function infrastructureLines(slice: Slice): string[] {
  return slice.ofType("InfrastructureElement").map((i) => {
    const x = p(i);
    const hosted = into(slice, i.key, "hosted_on");
    return `[${i.key}] ${x.name} (${String(x.kind).replace(/_/g, " ")}): ${cut(x.description, 160)}${x.sizing ? ` Sizing: ${cut(x.sizing, 120)}` : ""}${hosted.length ? ` Hosts ${hosted.join(", ")}.` : ""}`;
  });
}

/** Decisions with their options and criteria (and scores, recommendation and choice once they exist). */
export function decisionLines(slice: Slice, opts: { rationale?: boolean } = {}): string[] {
  return slice.ofType("Decision").map((d) => {
    const x = p(d) as { question: string; options: string[]; recommended: string | null; chosen: string | null; rationale: string | null };
    const options = x.options.map((k) => {
      const t = slice.byKey.get(k);
      return t ? `${k} ${p(t).name} (${p(t).category}, learning cost ${p(t).learning_cost})` : k;
    });
    const crit = slice.ofType("Criterion").filter((c) => p(c).decision === d.key).map((c) => `${c.key} ${p(c).name}${typeof p(c).weight === "number" ? ` (weight ${p(c).weight})` : ""}`);
    return `[${d.key}] ${x.question} Options: ${options.join("; ")}. Criteria: ${crit.join("; ") || "none"}.` +
      (x.recommended ? ` Recommended: ${x.recommended}.` : "") +
      (x.chosen ? ` Chosen: ${x.chosen}.` : "") +
      (opts.rationale && x.rationale ? ` Trade-offs: ${cut(x.rationale, 400)}` : "");
  });
}
