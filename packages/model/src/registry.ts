import type { z } from "zod";
import { ENGINES, type EngineName, type Writer } from "./actors";
import * as M1 from "./payloads/milestone1";
import * as R from "./payloads/research";
import * as V from "./payloads/validate";
import * as A from "./payloads/architecture";
import * as EV from "./payloads/evolve";
import * as F from "./payloads/finalize";

/**
 * The entity type registry: every type of Project Model Spec v1.3 (Sections 5–6), with its key
 * prefix and its write ownership exactly as resolved in Engine Contracts Section 2.3.
 *
 * A type whose `payload` is null is registered (so ownership and links are complete) but its
 * schema arrives with the engine that writes it. Until then the pipeline refuses to create it.
 */

export interface FieldOwnership {
  /** Writers allowed to change this field (R2). */
  owners: readonly Writer[];
  /** The value the creator must leave in place when it is not the field's owner. */
  initial: unknown;
}

export interface Ownership {
  /** Writers that may create the type. */
  creators: readonly Writer[];
  /** R3: only the writer that created an entity may update it (apart from fields owned by others). */
  creatorOwned: boolean;
  /** R2: fields owned by a writer other than the creator. */
  fields: Readonly<Record<string, FieldOwnership>>;
  /** Fields CORE derives deterministically; no engine may set them. */
  derived: readonly string[];
}

export interface RefField {
  /** A top-level field, or a dotted path into a list of objects ("associations.target"). */
  field: string;
  /** Allowed target types, or "any". */
  targets: readonly EntityTypeName[] | "any";
  many: boolean;
}

export interface EntityTypeInfo {
  name: EntityTypeName;
  prefix: string;
  pack: "software" | "ml_data";
  ownership: Ownership;
  payload: z.ZodType | null;
  refFields: readonly RefField[];
}

export const ENTITY_TYPES = [
  // 5.1 Intent and context
  "Idea", "ProjectContext", "TeamMember", "Problem", "Objective", "Outcome", "UserPersona",
  // 5.2 Requirements
  "FunctionalRequirement", "NonFunctionalRequirement", "Constraint",
  // 5.3 Knowledge
  "Concept", "Prerequisite", "GlossaryTerm",
  // 5.4 Evidence
  "Source", "SourceExcerpt", "ResearchCoverage", "ExistingSolution", "Approach", "Limitation",
  // 5.5 Validation
  "Assumption", "FeasibilityFinding", "FeasibilityVerdict", "DifferentiationPoint", "Risk", "TestStrategyItem",
  // 5.6 Architecture
  "Component", "Responsibility", "Interface", "DataEntity", "DataStore", "InfrastructureElement",
  "TechnologyOption", "Decision", "Criterion", "Score",
  // 5.7 Relations as entities
  "Dependency", "DataFlow",
  // 5.8 Analysis
  "Estimate",
  // 5.9 Exploration
  "ArchitectureVariant", "Enhancement", "ImpactReport",
  // 5.10 Plan
  "Milestone", "WorkPackage",
  // 5.12 GENESIS reconstruction
  "SystemInput", "ProcessingStep", "SystemOutput", "Feature", "ConceptualBlock",
  // 5.11 Meta
  "OpenQuestion", "SectionNarrative",
  // 6 ML/Data pack
  "Dataset", "ModelOption", "Metric", "Baseline", "ExperimentPlan",
] as const;
export type EntityTypeName = (typeof ENTITY_TYPES)[number];

const ALL_ENGINES: readonly Writer[] = ENGINES;

/** Helpers for the ownership table. */
const single = (w: Writer, extra: Partial<Ownership> = {}): Ownership => ({
  creators: [w],
  creatorOwned: false,
  fields: {},
  derived: [],
  ...extra,
});
const creatorOwned = (ws: readonly Writer[], extra: Partial<Ownership> = {}): Ownership => ({
  creators: ws,
  creatorOwned: true,
  fields: {},
  derived: [],
  ...extra,
});
const owned = (owners: Writer | readonly Writer[], initial: unknown = null): FieldOwnership => ({
  owners: typeof owners === "string" ? [owners] : owners,
  initial,
});

type Def = Omit<EntityTypeInfo, "name" | "refFields"> & { refFields?: readonly RefField[] };

const DEFS: Record<EntityTypeName, Def> = {
  Idea: { prefix: "IDEA", pack: "software", ownership: single("user"), payload: M1.Idea },
  ProjectContext: {
    prefix: "CTX",
    pack: "software",
    ownership: single("user", {
      fields: {
        name: owned("GENESIS"),
        one_line: owned("GENESIS"),
        project_types: owned("GENESIS", []),
        enabled_packs: owned("GENESIS", []),
      },
    }),
    payload: M1.ProjectContext,
  },
  TeamMember: { prefix: "TM", pack: "software", ownership: single("user"), payload: M1.TeamMember },
  Problem: { prefix: "PRB", pack: "software", ownership: single("GENESIS"), payload: M1.Problem },
  Objective: { prefix: "OBJ", pack: "software", ownership: single("GENESIS"), payload: M1.Objective },
  Outcome: { prefix: "OUT", pack: "software", ownership: single("GENESIS"), payload: M1.Outcome },
  UserPersona: { prefix: "PER", pack: "software", ownership: single("GENESIS"), payload: M1.UserPersona },
  FunctionalRequirement: { prefix: "FR", pack: "software", ownership: single("GENESIS"), payload: M1.FunctionalRequirement },
  NonFunctionalRequirement: {
    prefix: "NFR",
    pack: "software",
    ownership: single("GENESIS", { fields: { target: owned("QUANTUM") } }),
    payload: M1.NonFunctionalRequirement,
  },
  Constraint: {
    prefix: "CON",
    pack: "software",
    ownership: { creators: ["GENESIS", "user"], creatorOwned: false, fields: {}, derived: [] },
    payload: M1.Constraint,
  },

  Concept: { prefix: "CPT", pack: "software", ownership: single("COGNITO"), payload: R.Concept },
  Prerequisite: { prefix: "PRQ", pack: "software", ownership: single("COGNITO"), payload: R.Prerequisite },
  GlossaryTerm: { prefix: "GLO", pack: "software", ownership: single("COGNITO"), payload: R.GlossaryTerm },

  Source: { prefix: "SRC", pack: "software", ownership: single("ORACLE", { derived: ["credibility_tier"] }), payload: R.Source },
  SourceExcerpt: {
    prefix: "EXC",
    pack: "software",
    ownership: single("ORACLE"),
    payload: R.SourceExcerpt,
    refFields: [{ field: "source", targets: ["Source"], many: false }],
  },
  ResearchCoverage: { prefix: "COV", pack: "software", ownership: single("ORACLE"), payload: R.ResearchCoverage },
  ExistingSolution: { prefix: "EXS", pack: "software", ownership: single("ORACLE"), payload: R.ExistingSolution },
  Approach: { prefix: "APR", pack: "software", ownership: single("ORACLE"), payload: R.Approach },
  Limitation: {
    prefix: "LIM",
    pack: "software",
    ownership: creatorOwned(["ORACLE", "VERITAS"]),
    payload: R.Limitation,
    refFields: [{ field: "applies_to", targets: ["Approach", "ExistingSolution", "TechnologyOption"], many: false }],
  },

  Assumption: {
    prefix: "ASM",
    pack: "software",
    ownership: creatorOwned(ALL_ENGINES, {
      fields: { status: owned("VERITAS", "unverified"), validation_note: owned("VERITAS") },
    }),
    payload: M1.Assumption,
  },
  FeasibilityFinding: { prefix: "FEA", pack: "software", ownership: single("VERITAS"), payload: V.FeasibilityFinding },
  FeasibilityVerdict: { prefix: "VRD", pack: "software", ownership: single("VERITAS"), payload: V.FeasibilityVerdict },
  DifferentiationPoint: {
    prefix: "DIF",
    pack: "software",
    ownership: single("VERITAS"),
    payload: V.DifferentiationPoint,
    refFields: [{ field: "compared_to", targets: ["ExistingSolution"], many: true }],
  },
  Risk: {
    prefix: "RSK",
    pack: "software",
    ownership: single("VERITAS", {
      fields: { likelihood: owned("QUANTUM"), impact: owned("QUANTUM") },
      derived: ["score"],
    }),
    payload: V.Risk,
  },
  TestStrategyItem: { prefix: "TST", pack: "software", ownership: single("VERITAS"), payload: F.TestStrategyItem },

  Component: { prefix: "CMP", pack: "software", ownership: single("ATLAS"), payload: A.Component },
  Responsibility: {
    prefix: "RSP",
    pack: "software",
    ownership: single("ATLAS"),
    payload: A.Responsibility,
    refFields: [{ field: "component", targets: ["Component"], many: false }],
  },
  Interface: {
    prefix: "IFC",
    pack: "software",
    ownership: single("ATLAS"),
    payload: A.Interface,
    refFields: [
      { field: "provider", targets: ["Component"], many: false },
      { field: "consumers", targets: ["Component", "UserPersona"], many: true },
    ],
  },
  DataEntity: {
    prefix: "DEN",
    pack: "software",
    ownership: single("ATLAS"),
    payload: A.DataEntity,
    refFields: [{ field: "associations.target", targets: ["DataEntity"], many: true }],
  },
  DataStore: {
    prefix: "DST",
    pack: "software",
    ownership: single("ATLAS"),
    payload: A.DataStore,
    refFields: [{ field: "holds", targets: ["DataEntity"], many: true }],
  },
  InfrastructureElement: { prefix: "INF", pack: "software", ownership: single("ATLAS"), payload: A.InfrastructureElement },
  TechnologyOption: { prefix: "TEC", pack: "software", ownership: single("ATLAS"), payload: A.TechnologyOption },
  Decision: {
    prefix: "DEC",
    pack: "software",
    ownership: single("ATLAS", {
      fields: { recommended: owned("QUANTUM"), chosen: owned("user"), decided_by: owned("user") },
      // E1: status open → recommended → decided follows from `recommended` and `chosen`.
      derived: ["status"],
    }),
    payload: A.Decision,
    refFields: [
      { field: "options", targets: ["TechnologyOption", "ArchitectureVariant"], many: true },
      { field: "recommended", targets: ["TechnologyOption", "ArchitectureVariant"], many: false },
      { field: "chosen", targets: ["TechnologyOption", "ArchitectureVariant"], many: false },
    ],
  },
  Criterion: {
    prefix: "CRT",
    pack: "software",
    ownership: single("ATLAS", { fields: { weight: owned("QUANTUM") } }),
    payload: A.Criterion,
    refFields: [{ field: "decision", targets: ["Decision"], many: false }],
  },
  Score: {
    prefix: "SCR",
    pack: "software",
    ownership: single("QUANTUM"),
    payload: A.Score,
    refFields: [
      { field: "decision", targets: ["Decision"], many: false },
      { field: "option", targets: ["TechnologyOption", "ArchitectureVariant"], many: false },
      { field: "criterion", targets: ["Criterion"], many: false },
    ],
  },

  Dependency: {
    prefix: "DEP",
    pack: "software",
    ownership: single("NEXUS"),
    payload: A.Dependency,
    refFields: [
      { field: "from", targets: ["Component"], many: false },
      { field: "to", targets: ["Component", "InfrastructureElement", "TechnologyOption"], many: false },
    ],
  },
  DataFlow: {
    prefix: "DFL",
    pack: "software",
    ownership: single("NEXUS"),
    payload: A.DataFlow,
    refFields: [
      { field: "from", targets: ["Component", "DataStore", "UserPersona"], many: false },
      { field: "to", targets: ["Component", "DataStore", "UserPersona"], many: false },
      { field: "carries", targets: ["DataEntity"], many: true },
    ],
  },
  Estimate: {
    prefix: "EST",
    pack: "software",
    ownership: single("QUANTUM"),
    payload: V.Estimate,
    refFields: [{ field: "subject", targets: ["Component", "WorkPackage", "InfrastructureElement", "Milestone", "ProjectContext"], many: false }],
  },
  // E15: the user owns decision_state (adopt, reject, defer at Checkpoint 4).
  ArchitectureVariant: {
    prefix: "VAR",
    pack: "software",
    ownership: single("EVOLVE", { fields: { decision_state: owned("user", "proposed") } }),
    payload: EV.ArchitectureVariant,
    refFields: [
      { field: "changes.decision", targets: ["Decision"], many: true },
      { field: "changes.option", targets: ["TechnologyOption"], many: true },
      { field: "changes.component", targets: ["Component"], many: true },
    ],
  },
  Enhancement: {
    prefix: "ENH",
    pack: "software",
    ownership: single("EVOLVE", { fields: { decision_state: owned("user", "proposed") } }),
    payload: EV.Enhancement,
    refFields: [{ field: "touches", targets: ["Component", "FunctionalRequirement", "NonFunctionalRequirement", "DataEntity", "DataStore", "InfrastructureElement", "Interface"], many: true }],
  },
  ImpactReport: {
    prefix: "IMR",
    pack: "software",
    ownership: single("CORE", { fields: { summary: owned("EVOLVE") } }),
    payload: EV.ImpactReport,
    refFields: [
      { field: "subject", targets: ["ArchitectureVariant", "Enhancement"], many: false },
      { field: "affected", targets: ["Component", "FunctionalRequirement", "NonFunctionalRequirement", "DataEntity", "DataStore", "InfrastructureElement", "Interface", "Decision", "Dependency", "DataFlow", "Risk"], many: true },
      { field: "risk_changes.risk", targets: ["Risk"], many: true },
      { field: "score_changes.decision", targets: ["Decision"], many: true },
    ],
  },
  Milestone: { prefix: "MLS", pack: "software", ownership: single("NEXUS"), payload: F.Milestone },
  WorkPackage: {
    prefix: "WP",
    pack: "software",
    ownership: single("NEXUS"),
    payload: F.WorkPackage,
    refFields: [
      { field: "milestone", targets: ["Milestone"], many: false },
      { field: "covers", targets: ["Component"], many: true },
      { field: "assignee", targets: ["TeamMember"], many: false },
    ],
  },

  SystemInput: { prefix: "SIN", pack: "software", ownership: single("GENESIS"), payload: M1.SystemInput },
  ProcessingStep: {
    prefix: "PRC",
    pack: "software",
    ownership: single("GENESIS"),
    payload: M1.ProcessingStep,
    refFields: [
      { field: "consumes", targets: ["SystemInput", "SystemOutput"], many: true },
      { field: "produces", targets: ["SystemOutput"], many: true },
    ],
  },
  SystemOutput: {
    prefix: "SOUT",
    pack: "software",
    ownership: single("GENESIS"),
    payload: M1.SystemOutput,
    refFields: [{ field: "delivered_to", targets: ["UserPersona"], many: true }],
  },
  Feature: { prefix: "FEAT", pack: "software", ownership: single("GENESIS"), payload: M1.Feature },
  ConceptualBlock: {
    prefix: "BLK",
    pack: "software",
    ownership: single("GENESIS"),
    payload: M1.ConceptualBlock,
    refFields: [{ field: "connects_to", targets: ["ConceptualBlock"], many: true }],
  },

  OpenQuestion: {
    prefix: "OQ",
    pack: "software",
    ownership: creatorOwned([...ALL_ENGINES, "user", "CORE"], {
      fields: { state: owned(["CORE", "user"], "open"), resolution: owned(["CORE", "user"]) },
    }),
    payload: M1.OpenQuestion,
    refFields: [{ field: "about", targets: "any", many: true }],
  },
  SectionNarrative: {
    prefix: "NAR",
    pack: "software",
    // The section's owner is checked separately (SECTION_OWNERS).
    ownership: { creators: [...ALL_ENGINES, "CORE"], creatorOwned: true, fields: {}, derived: [] },
    payload: M1.SectionNarrative,
    refFields: [{ field: "mentions", targets: "any", many: true }],
  },

  Dataset: {
    prefix: "DS",
    pack: "ml_data",
    ownership: creatorOwned(["ORACLE", "ATLAS"]),
    payload: R.Dataset,
    refFields: [{ field: "source", targets: ["Source"], many: false }],
  },
  ModelOption: { prefix: "MOD", pack: "ml_data", ownership: single("ATLAS"), payload: null },
  Metric: { prefix: "MET", pack: "ml_data", ownership: single("ATLAS", { fields: { target: owned("VERITAS") } }), payload: null },
  Baseline: { prefix: "BSL", pack: "ml_data", ownership: single("ORACLE"), payload: null },
  ExperimentPlan: { prefix: "EXP", pack: "ml_data", ownership: single("VERITAS"), payload: null },
};

export const REGISTRY: Readonly<Record<EntityTypeName, EntityTypeInfo>> = Object.fromEntries(
  ENTITY_TYPES.map((name) => {
    const d = DEFS[name];
    return [name, { name, ...d, refFields: d.refFields ?? [] }];
  }),
) as Record<EntityTypeName, EntityTypeInfo>;

export const isEntityType = (t: string): t is EntityTypeName => (ENTITY_TYPES as readonly string[]).includes(t);

export const typeByPrefix = (prefix: string): EntityTypeName | undefined =>
  ENTITY_TYPES.find((t) => REGISTRY[t].prefix === prefix);

/** Plan Section 5 (with E10: §1 is GENESIS only; §28 is CORE). */
export const SECTION_OWNERS: Readonly<Record<number, Writer>> = {
  1: "GENESIS", 2: "GENESIS", 3: "GENESIS", 4: "GENESIS", 5: "GENESIS", 6: "GENESIS",
  7: "COGNITO", 8: "COGNITO",
  9: "ORACLE",
  10: "VERITAS", 11: "VERITAS", 12: "VERITAS",
  13: "ATLAS", 14: "ATLAS", 15: "ATLAS",
  16: "NEXUS", 17: "NEXUS",
  18: "ATLAS", 19: "ATLAS", 20: "ATLAS", 21: "ATLAS",
  22: "QUANTUM",
  23: "VERITAS",
  24: "EVOLVE", 25: "EVOLVE",
  26: "NEXUS",
  27: "VERITAS",
  28: "CORE",
};

/** The types an engine may create, or whose fields it owns (its manifest `writes`, Architecture 4.1). */
export function writesOf(w: Writer): EntityTypeName[] {
  return ENTITY_TYPES.filter((t) => {
    const o = REGISTRY[t].ownership;
    return o.creators.includes(w) || Object.values(o.fields).some((f) => f.owners.includes(w));
  });
}

export type { EngineName, Writer };

/**
 * Derived fields (Spec 5.4): CORE computes them when an entity is written; no writer sets them.
 * Every field listed in an ownership's `derived` must have a rule here.
 */
export const DERIVED: Partial<Record<EntityTypeName, Record<string, (payload: Record<string, unknown>) => unknown>>> = {
  Source: { credibility_tier: (p) => R.credibilityTier(p.source_type as R.SourceType) },
  Risk: { score: V.riskScore },
  Decision: { status: A.decisionStatus },
};

/** The keys a reference field holds in a payload, following a dotted path into lists of objects. */
export function refValues(payload: Record<string, unknown>, field: string): string[] {
  const [head, ...rest] = field.split(".");
  const v = payload[head!];
  const items = Array.isArray(v) ? v : v == null ? [] : [v];
  if (!rest.length) return items.filter((x): x is string => typeof x === "string");
  return items.flatMap((x) => (x && typeof x === "object" ? refValues(x as Record<string, unknown>, rest.join(".")) : []));
}

