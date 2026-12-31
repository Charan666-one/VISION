import { describe, expect, it } from "vitest";
import { architectureDiagram, architectureDiagrams, dataFlowDiagram, dataModelDiagram, dependencyDiagram, split, toMermaid, toTable, type HoloEntity, type HoloRelation } from "../src";

const E: HoloEntity[] = [
  { key: "PER-001", type: "UserPersona", payload: { name: "Student" } },
  { key: "CMP-001", type: "Component", payload: { name: "Web app", kind: "frontend", is_external: false } },
  { key: "CMP-002", type: "Component", payload: { name: "Planner \"core\"", kind: "backend_service", is_external: false } },
  { key: "CMP-003", type: "Component", payload: { name: "Email", kind: "external_component", is_external: true } },
  { key: "IFC-001", type: "Interface", payload: { name: "Screens", provider: "CMP-001", consumers: ["PER-001"] } },
  { key: "IFC-002", type: "Interface", payload: { name: "Plan API", provider: "CMP-002", consumers: ["CMP-001", "CMP-999"] } },
  { key: "DST-001", type: "DataStore", payload: { name: "Plan DB", kind: "relational", holds: ["DEN-001"] } },
  { key: "DEN-001", type: "DataEntity", payload: { name: "Exam", attributes: [{ name: "date", type: "date" }, { name: "subject", type: "text" }], identifier: ["subject"], associations: [{ target: "DEN-002", cardinality: "one_to_many" }, { target: "DEN-404", cardinality: "one_to_one" }] } },
  { key: "DEN-002", type: "DataEntity", payload: { name: "Topic", attributes: [{ name: "title", type: "text" }], identifier: [], associations: [] } },
  { key: "INF-001", type: "InfrastructureElement", payload: { name: "Hosting", kind: "hosting" } },
  { key: "DEP-001", type: "Dependency", payload: { from: "CMP-001", to: "CMP-002", kind: "runtime", strength: "hard" } },
  { key: "DEP-002", type: "Dependency", payload: { from: "CMP-002", to: "INF-001", kind: "deployment", strength: "soft" } },
  { key: "DFL-001", type: "DataFlow", payload: { from: "PER-001", to: "CMP-001", carries: ["DEN-001"], sensitive: true } },
];
const R: HoloRelation[] = [
  { link_type: "hosted_on", from_key: "CMP-001", to_key: "INF-001" },
  { link_type: "reads_writes", from_key: "CMP-002", to_key: "DST-001" },
];

describe("HOLO diagrams", () => {
  it("draws only what is in the model, every node and edge mapping to an entity", () => {
    const a = architectureDiagram(E, R);
    expect(a.nodes.map((n) => n.id)).toEqual(["CMP-001", "CMP-002", "CMP-003", "DST-001", "INF-001", "PER-001"]);
    // More than two personas collapse into one node; edges between the same nodes merge.
    const crowd = [...E, { key: "PER-002", type: "UserPersona", payload: { name: "Tutor" } }, { key: "PER-003", type: "UserPersona", payload: { name: "Parent" } },
      { key: "IFC-003", type: "Interface", payload: { name: "Settings", provider: "CMP-001", consumers: ["PER-001", "PER-002", "PER-003"] } }];
    const c = architectureDiagram(crowd, R);
    expect(c.nodes.filter((n) => n.shape === "person").map((n) => [n.id, n.label])).toEqual([["users", "Users (3)"]]);
    expect(c.edges.filter((e) => e.from === "users")).toEqual([{ from: "users", to: "CMP-001", label: "Screens, Settings", source: "IFC-001, IFC-003", dashed: false }]);
    expect(a.edges).toContainEqual({ from: "CMP-001", to: "CMP-002", label: "Plan API", source: "IFC-002", dashed: false });
    expect(a.edges.some((e) => e.from === "CMP-999" || e.to === "CMP-999")).toBe(false);
    expect(dependencyDiagram(E).edges.map((e) => [e.source, e.dashed])).toEqual([["DEP-001", false], ["DEP-002", true]]);
    expect(dataFlowDiagram(E).edges[0]!.label).toBe("Exam (sensitive)");
    const er = dataModelDiagram(E);
    expect(er.edges).toEqual([{ from: "DEN-001", to: "DEN-002", label: "one to many", source: "DEN-001.associations", dashed: false }]);
    expect(er.attributes!["DEN-001"]).toContainEqual({ name: "subject", type: "text", key: true });
  });

  it("produces the same Mermaid text for the same model, with labels escaped", () => {
    const a = toMermaid(architectureDiagram(E, R));
    expect(toMermaid(architectureDiagram([...E].reverse(), [...R].reverse()))).toBe(a);
    expect(a).toContain(`CMP_002["Planner  core"]`.replace("  ", " "));
    expect(a).toContain(`CMP_001 -->|"Plan API"| CMP_002`);
    expect(a).toContain(`INF_001{{"Hosting"}}`);
    expect(toMermaid(dataModelDiagram(E))).toContain("DEN_001 ||--o{ DEN_002");
  });

  it("gives every diagram a table built from the same specification", () => {
    const t = toTable(dependencyDiagram(E));
    expect(t.rows).toEqual([["Web app (CMP-001)", "runtime", "Planner \"core\" (CMP-002)", "DEP-001"], ["Planner \"core\" (CMP-002)", "deployment", "Hosting (INF-001)", "DEP-002"]]);
    const er = toTable(dataModelDiagram(E));
    expect(er.rows.length).toBe(1 + 0);
  });

  it("splits a diagram over 40 nodes by group, with an overview on top", () => {
    const many: HoloEntity[] = Array.from({ length: 45 }, (_, i) => ({ key: `CMP-${String(i + 1).padStart(3, "0")}`, type: "Component", payload: { name: `Part ${i + 1}`, kind: "worker", is_external: i >= 40 } }));
    const parts = split(architectureDiagram(many, []));
    expect(parts.map((p) => p.title)).toEqual(["System architecture · overview", "System architecture · External", "System architecture · System"]);
    expect(parts[2]!.nodes).toHaveLength(40);
    expect(architectureDiagrams([], [])).toEqual([]);
  });
});
