import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  Payloads,
  Proposal,
  REGISTRY,
  canCreate,
  canWriteSection,
  checkLink,
  editableFields,
  proposalJsonSchemaFor,
  reservedOnCreate,
} from "../src";

const canWriteType = (w: string, t: string) => canCreate(w as never, t as never);

describe("ownership rules R1–R4", () => {
  it("R1: only the type's writer creates it", () => {
    expect(canCreate("GENESIS", "FunctionalRequirement")).toBe(true);
    expect(canCreate("ATLAS", "FunctionalRequirement")).toBe(false);
    expect(canCreate("user", "FunctionalRequirement")).toBe(true);
  });

  it("R2: a creator must leave others' fields at their initial value", () => {
    expect(reservedOnCreate("GENESIS", "NonFunctionalRequirement")).toEqual({ target: null });
    expect(reservedOnCreate("ATLAS", "Assumption")).toEqual({ status: "unverified", validation_note: null });
    expect(reservedOnCreate("VERITAS", "Assumption")).toEqual({});
    expect(editableFields("QUANTUM", "NonFunctionalRequirement", "GENESIS")).toEqual({ kind: "only", fields: ["target"] });
    const genesis = editableFields("GENESIS", "NonFunctionalRequirement", "GENESIS");
    expect(genesis.kind).toBe("only");
    expect(genesis.kind === "only" && genesis.fields).not.toContain("target");
  });

  it("R3: on a creator-owned type only the creator edits it", () => {
    expect(editableFields("ATLAS", "Assumption", "ATLAS").kind).toBe("only");
    expect(editableFields("GENESIS", "Assumption", "ATLAS")).toEqual({ kind: "none" });
    expect(editableFields("VERITAS", "Assumption", "ATLAS")).toEqual({ kind: "only", fields: ["status", "validation_note"] });
  });

  it("R4: every engine may create Assumptions and OpenQuestions", () => {
    for (const e of ["GENESIS", "COGNITO", "ORACLE", "VERITAS", "ATLAS", "NEXUS", "QUANTUM", "EVOLVE"] as const) {
      expect(canCreate(e, "Assumption")).toBe(true);
      expect(canCreate(e, "OpenQuestion")).toBe(true);
    }
  });

  it("only a section's owner writes its narrative", () => {
    expect(canWriteSection("GENESIS", 1)).toBe(true);
    expect(canWriteSection("CORE", 1)).toBe(false);
    expect(canWriteSection("ATLAS", 13)).toBe(true);
  });
});

describe("links", () => {
  it("allows listed links for the listed writer only", () => {
    expect(checkLink("serves", "FunctionalRequirement", "UserPersona", "GENESIS", canWriteType)).toBeNull();
    expect(checkLink("serves", "FunctionalRequirement", "UserPersona", "ATLAS", canWriteType)).toMatch(/created by GENESIS/);
    expect(checkLink("serves", "Objective", "UserPersona", "GENESIS", canWriteType)).toMatch(/not allowed/);
    expect(checkLink("constrained_by", "Component", "Constraint", "ATLAS", canWriteType)).toBeNull();
    expect(checkLink("bogus", "Objective", "Problem", "GENESIS", canWriteType)).toMatch(/unknown/);
  });

  it("supersedes links two entities of the same type", () => {
    expect(checkLink("supersedes", "FunctionalRequirement", "FunctionalRequirement", "GENESIS", canWriteType)).toBeNull();
    expect(checkLink("supersedes", "FunctionalRequirement", "Feature", "GENESIS", canWriteType)).toMatch(/same type/);
  });
});

describe("payload schemas follow the strict rules", () => {
  it("reject unknown fields and missing nullable fields", () => {
    const ok = { statement: "Students lose track of revision", priority: "must" };
    expect(Payloads.Objective.safeParse(ok).success).toBe(true);
    expect(Payloads.Objective.safeParse({ ...ok, extra: 1 }).success).toBe(false);
    const outcome = { description: "d", indicator: "i", target: null, timeframe: null };
    expect(Payloads.Outcome.safeParse(outcome).success).toBe(true);
    const { target: _omit, ...missing } = outcome;
    expect(Payloads.Outcome.safeParse(missing).success).toBe(false);
  });

  it("enforce string limits and ranges", () => {
    expect(Payloads.Objective.safeParse({ statement: "x".repeat(301), priority: "must" }).success).toBe(false);
    const ctx = {
      name: null, one_line: null, purpose: "academic", deadline: "2027-05-01", team_size: 1,
      skill_level: "intermediate", hours_per_week: { low: 10, likely: 8, high: 12, unit: "hours" },
      monthly_budget: null, project_types: [], enabled_packs: [],
    };
    expect(Payloads.ProjectContext.safeParse(ctx).success).toBe(false);
    ctx.hours_per_week = { low: 6, likely: 8, high: 12, unit: "hours" };
    expect(Payloads.ProjectContext.safeParse(ctx).success).toBe(true);
  });

  it("produce strict JSON Schemas: every object closed and every field required", () => {
    const schema = proposalJsonSchemaFor(["Problem", "Objective", "FunctionalRequirement", "Assumption"]);
    const visit = (node: unknown): void => {
      if (!node || typeof node !== "object") return;
      const n = node as Record<string, unknown>;
      if (n.type === "object" && n.properties) {
        expect(n.additionalProperties).toBe(false);
        expect(new Set(n.required as string[])).toEqual(new Set(Object.keys(n.properties as object)));
      }
      Object.values(n).forEach(visit);
    };
    visit(schema);
    expect(JSON.stringify(schema).length).toBeGreaterThan(1000);
  });

  it("every implemented payload has a schema that converts to JSON Schema", () => {
    for (const info of Object.values(REGISTRY)) {
      if (info.payload) expect(() => z.toJSONSchema(info.payload!, { unrepresentable: "any" })).not.toThrow();
    }
  });
});

describe("proposal envelope", () => {
  it("accepts a well-formed proposal and rejects too many operations", () => {
    const op = {
      op: "create", temp_ref: "new:1", type: "Objective",
      payload: { statement: "s", priority: "must" },
      provenance: { kind: "inference", excerpt_refs: [], assumption_refs: [], basis_note: null },
      confidence: { level: "medium", justification: "j" },
    };
    const p = { engine: "GENESIS", task_id: "t", input_version: 0, operations: [op], open_questions: [], notes: null };
    expect(Proposal.safeParse(p).success).toBe(true);
    expect(Proposal.safeParse({ ...p, operations: Array(61).fill(op) }).success).toBe(false);
  });
});
