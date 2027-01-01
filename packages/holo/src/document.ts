/**
 * The document model (Blueprint Template Section 1; Architecture 4.5): one model version becomes
 * Parts I–V, sections 1–28, front matter, references and appendices. Every renderer reads only
 * this, so the formats cannot drift apart (D12). Nothing in it is written by a model except the
 * SectionNarrative texts, which are entities.
 */

import type { HoloRelation } from "./index";

/** Provenance marks (template 2.2). Evidence is shown as citation numbers, not as a mark. */
export type Mark = "user" | "inferred" | "confirmed" | "uncertain";

export interface Row {
  key: string | null;
  mark: Mark | null;
  /** Reference numbers (template 5.2). */
  cites: number[];
  cells: string[];
  /** Highlighted rows, e.g. risks scoring 15 or more. */
  highlight?: boolean;
}

export interface Table {
  kind: "table";
  /** "Table 5.1". */
  id: string;
  caption: string;
  columns: string[];
  rows: Row[];
  /** A design artefact (D6): the renderer puts the label with it (C7). */
  artefact?: boolean;
}

export interface Entry {
  key: string;
  title: string;
  mark: Mark;
  cites: number[];
  fields: { label: string; value: string }[];
}

export type CalloutType = "verdict" | "artefact" | "gap" | "na" | "assumption" | "override";

export type Block =
  | { kind: "narrative"; key: string; mark: Mark; text: string }
  | Table
  | { kind: "entries"; items: Entry[] }
  | { kind: "figures"; items: { label: string; value: string }[] }
  | { kind: "diagram"; id: string; caption: string; description: string; mermaid: string; table: Table }
  | { kind: "callout"; type: CalloutType; text: string }
  /** A fixed template string (template 1.1 rule), or text computed from entities. */
  | { kind: "paragraph"; text: string }
  | { kind: "subheading"; number: string; title: string }
  | { kind: "bullets"; items: string[] };

export interface Section {
  number: number;
  title: string;
  /** The N/A justification when the section is not applicable (template 3). */
  na: string | null;
  depth: "basic" | "standard" | "deep" | null;
  gaps: string | null;
  blocks: Block[];
}

export interface Part {
  number: "I" | "II" | "III" | "IV" | "V";
  title: string;
  sections: Section[];
}

export interface Reference {
  n: number;
  key: string;
  /** IEEE style (template 5.2). */
  text: string;
  url: string | null;
}

export interface Appendix {
  letter: "A" | "B" | "C" | "D" | "E";
  title: string;
  blocks: Block[];
}

export interface TemplateCheck {
  id: "C1" | "C2" | "C3" | "C4" | "C5" | "C6" | "C7" | "C8" | "C9";
  rule: string;
  ok: boolean;
  detail: string;
  /** The section where a failure is shown as a Gap callout. */
  section: number | null;
}

export interface BlueprintDocument {
  template: string;
  variant: "full";
  meta: {
    title: string;
    oneLine: string | null;
    author: string;
    /** ISO date of generation. */
    date: string;
    blueprintVersion: string;
    modelVersion: number;
    generatedAt: string;
    researchAsOf: string | null;
    quality: { passed: number; acknowledged: number; failed: number };
  };
  howToRead: Block[];
  parts: Part[];
  references: Reference[];
  appendices: Appendix[];
  checks: TemplateCheck[];
  /** For the cross-format check (template 7). */
  counts: { sections: number; requirements: number; components: number; risks: number; references: number };
}

/** What the assembler reads: one model version and the facts about how it was made. */
export interface BlueprintInput {
  project: { title: string; owner: string; version: number };
  entities: DocEntity[];
  relations: HoloRelation[];
  /** The checkpoint decision log (template Appendix D). */
  decisions: { checkpoint: string; decision: string; decidedAt: string; differs: boolean; projectVersion: number }[];
  /** Model use from the cost ledger (template Appendix E). */
  modelUse: { engine: string; tier: string; modelId: string; promptVersion: string; calls: number }[];
  /** Gate results at render time. */
  gates: { passed: string[]; acknowledged: string[]; failed: string[] };
  generatedAt: string;
  renderNumber: number;
}

export interface DocEntity {
  key: string;
  type: string;
  status: string;
  payload: Record<string, unknown>;
  provenance: { kind: string; excerpt_refs: string[]; assumption_refs: string[]; basis_note: string | null };
  confidence: { level: string; justification?: string | null };
  produced_by: { actor_type: string; actor: string; prompt_version: string | null; model_id: string | null };
}

export const TEMPLATE_VERSION = "blueprint-template@1";

export const PARTS: { number: Part["number"]; title: string; sections: number[] }[] = [
  { number: "I", title: "Understanding", sections: [1, 2, 3, 4, 5, 6, 7, 8] },
  { number: "II", title: "Research & Validation", sections: [9, 10, 11, 12] },
  { number: "III", title: "Architecture", sections: [13, 14, 15, 16, 17, 18, 19, 20, 21] },
  { number: "IV", title: "Analysis & Decisions", sections: [22, 23, 24] },
  { number: "V", title: "Evolution & Execution Plan", sections: [25, 26, 27, 28] },
];

export const SECTION_TITLES: Record<number, string> = {
  1: "Project overview", 2: "Problem statement", 3: "Objectives and expected outcomes", 4: "Target users",
  5: "Functional requirements", 6: "Non-functional requirements", 7: "Technical domain explanation", 8: "Knowledge prerequisites",
  9: "Existing solution research", 10: "Differentiation analysis", 11: "Assumptions and constraints", 12: "Technical feasibility assessment",
  13: "System architecture", 14: "Component decomposition", 15: "Component responsibilities", 16: "Dependency graph",
  17: "Data-flow diagrams", 18: "Technology evaluation", 19: "Database design (data design)", 20: "API and interface specifications",
  21: "Infrastructure requirements", 22: "Resource and cost estimates", 23: "Risk analysis", 24: "Alternative architectural approaches",
  25: "Recommended features and enhancements", 26: "Implementation roadmap", 27: "Testing and evaluation strategy", 28: "Open questions and unresolved decisions",
};

/** Sections that are never N/A in a full blueprint (template 3). */
export const NEVER_NA = [1, 2, 3, 4, 5, 7, 9, 10, 11, 12, 22, 23, 26, 28];

export const MARK_SYMBOL: Record<Mark, string> = { user: "●", inferred: "○", confirmed: "✓", uncertain: "◌" };
export const MARK_WORD: Record<Mark, string> = { user: "user", inferred: "inferred", confirmed: "confirmed", uncertain: "uncertain" };
export const MARK_LABEL: Record<Mark, string> = { user: "User-provided", inferred: "AI-inferred", confirmed: "User-confirmed", uncertain: "Uncertain" };
export const ARTEFACT_LABEL = "Design artefact — not for direct execution";
