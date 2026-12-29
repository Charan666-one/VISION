import type { Writer } from "./actors";
import type { EntityTypeName } from "./registry";

/** Project Model Spec 7.2. A link is valid only between the listed types, created by the listed writer. */
export interface LinkRule {
  from: readonly EntityTypeName[];
  to: readonly EntityTypeName[];
  creator: Writer;
}

export const LINK_TYPES = {
  addresses: [{ from: ["Objective"], to: ["Problem"], creator: "GENESIS" }],
  measured_by: [{ from: ["Objective"], to: ["Outcome"], creator: "GENESIS" }],
  derives_from: [{ from: ["FunctionalRequirement", "NonFunctionalRequirement"], to: ["Objective"], creator: "GENESIS" }],
  serves: [{ from: ["FunctionalRequirement"], to: ["UserPersona"], creator: "GENESIS" }],
  constrained_by: [
    { from: ["FunctionalRequirement", "NonFunctionalRequirement"], to: ["Constraint"], creator: "GENESIS" },
    { from: ["Component", "Decision"], to: ["Constraint"], creator: "ATLAS" },
  ],
  requires_knowledge: [
    { from: ["Component", "TechnologyOption", "FunctionalRequirement"], to: ["Concept", "Prerequisite"], creator: "COGNITO" },
  ],
  implements: [{ from: ["Component"], to: ["FunctionalRequirement", "NonFunctionalRequirement"], creator: "ATLAS" }],
  consumes_interface: [{ from: ["Component"], to: ["Interface"], creator: "ATLAS" }],
  reads_writes: [{ from: ["Component"], to: ["DataStore"], creator: "ATLAS" }],
  hosted_on: [{ from: ["Component", "DataStore"], to: ["InfrastructureElement"], creator: "ATLAS" }],
  uses_technology: [{ from: ["Component", "DataStore", "InfrastructureElement"], to: ["TechnologyOption"], creator: "ATLAS" }],
  realises: [{ from: ["Component"], to: ["ModelOption"], creator: "ATLAS" }],
  trained_or_evaluated_on: [{ from: ["ModelOption"], to: ["Dataset"], creator: "ATLAS" }],
  verifies: [
    { from: ["TestStrategyItem"], to: ["FunctionalRequirement", "NonFunctionalRequirement", "Interface", "Metric"], creator: "VERITAS" },
  ],
  affects: [{ from: ["Risk"], to: ["Component", "Assumption", "Milestone", "Dataset", "Decision"], creator: "VERITAS" }],
  precedes: [{ from: ["WorkPackage"], to: ["WorkPackage"], creator: "NEXUS" }],
  part_of: [{ from: ["FunctionalRequirement"], to: ["Feature"], creator: "GENESIS" }],
  performs: [{ from: ["ConceptualBlock"], to: ["ProcessingStep"], creator: "GENESIS" }],
  refined_into: [{ from: ["ConceptualBlock"], to: ["Component"], creator: "ATLAS" }],
} as const satisfies Record<string, readonly LinkRule[]>;

/** `supersedes` (any type → the same type) is checked separately: its creator is the writer of that type. */
export const LINK_TYPE_NAMES: [string, ...string[]] = ["supersedes", ...Object.keys(LINK_TYPES)];
export type LinkTypeName = keyof typeof LINK_TYPES | "supersedes";

/** Returns null when the link is allowed, or the reason it is not. */
export function checkLink(
  linkType: string,
  fromType: EntityTypeName,
  toType: EntityTypeName,
  writer: Writer,
  canWriteType: (w: Writer, t: EntityTypeName) => boolean,
): string | null {
  if (linkType === "supersedes") {
    if (fromType !== toType) return `supersedes must link two entities of the same type (got ${fromType} → ${toType})`;
    return writer === "user" || canWriteType(writer, fromType) ? null : `${writer} does not write ${fromType}`;
  }
  const rules = (LINK_TYPES as Record<string, readonly LinkRule[]>)[linkType];
  if (!rules) return `unknown link type "${linkType}"`;
  const rule = rules.find((r) => r.from.includes(fromType) && r.to.includes(toType));
  if (!rule) return `${linkType} is not allowed from ${fromType} to ${toType}`;
  if (writer !== "user" && rule.creator !== writer) return `${linkType} from ${fromType} is created by ${rule.creator}, not ${writer}`;
  return null;
}
