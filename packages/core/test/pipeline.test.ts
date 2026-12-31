import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  confirmEntities,
  entityHistory,
  getEntity,
  listActive,
  listEntities,
  listRelations,
  listSuggestions,
  resolveSuggestion,
  submitProposal,
  userActor,
  type Db,
  type SubmitContext,
} from "../src";
import { FR, OBJECTIVE, PROBLEM, create, engine, freshDb, inference, newProject, proposal } from "./helpers";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await freshDb()));
afterAll(async () => close());

const ctxFor = (projectId: string, writer: string, extra: Partial<SubmitContext> = {}): SubmitContext => ({
  projectId,
  writer: writer as SubmitContext["writer"],
  producedBy: writer === "user" ? userActor("u") : engine(writer),
  origin: writer === "user" ? "user_edit" : "engine_proposal",
  ...extra,
});

describe("commit", () => {
  it("creates entities with keys, versions, links and reference edges in one changeset", async () => {
    const { projectId } = await newProject(db);
    const r = await submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [
      create(1, "Problem", PROBLEM),
      create(2, "Objective", OBJECTIVE),
      create(3, "FunctionalRequirement", FR("The system shall schedule reviews.")),
      { op: "link", link_type: "addresses", from: "new:2", to: "new:1" },
      { op: "link", link_type: "derives_from", from: "new:3", to: "new:2" },
      create(4, "SystemInput", { name: "Notes", kind: "file", description: "Lecture notes", example: null }),
      create(5, "SystemOutput", { name: "Plan", kind: "ui_view", description: "Revision plan", delivered_to: [] }),
      create(6, "ProcessingStep", { name: "Plan", description: "Make a plan", consumes: ["new:4"], produces: ["new:5"], uses_ml: false }),
    ]));
    expect(r.status).toBe("committed");
    if (r.status !== "committed") return;
    expect(r.projectVersion).toBe(1);
    expect(r.keys).toEqual({
      "new:1": "PRB-001", "new:2": "OBJ-001", "new:3": "FR-001", "new:4": "SIN-001", "new:5": "SOUT-001", "new:6": "PRC-001",
    });
    const prc = await getEntity(db, projectId, "PRC-001");
    expect(prc?.payload.consumes).toEqual(["SIN-001"]);
    expect(prc?.status).toBe("proposed");
    expect(prc?.creator).toBe("GENESIS");
    const rels = await listRelations(db, projectId);
    expect(rels.map((x) => `${x.from_key} ${x.link_type} ${x.to_key}`)).toEqual([
      "OBJ-001 addresses PRB-001",
      "FR-001 derives_from OBJ-001",
      "PRC-001 ref:consumes SIN-001",
      "PRC-001 ref:produces SOUT-001",
    ]);
  });

  it("never reuses a key, even after retirement", async () => {
    const { projectId } = await newProject(db);
    const c = ctxFor(projectId, "GENESIS");
    await submitProposal(db, c, proposal("GENESIS", [create(1, "Objective", OBJECTIVE)]));
    await submitProposal(db, c, proposal("GENESIS", [{ op: "retire", id: "OBJ-001", to: "rejected", replacement: null, reason: "Duplicate." }]));
    const r = await submitProposal(db, c, proposal("GENESIS", [create(1, "Objective", OBJECTIVE)]));
    expect(r.status === "committed" && r.keys["new:1"]).toBe("OBJ-002");
  });
});

describe("step 1: schema", () => {
  it("rejects invalid payloads for repair, with the field path", async () => {
    const { projectId } = await newProject(db);
    const r = await submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [
      create(1, "Objective", { statement: "x".repeat(400), priority: "must" }),
    ]));
    expect(r).toMatchObject({ status: "rejected", step: 1, retry: "repair" });
    expect(r.status === "rejected" && r.issues[0]!.message).toMatch(/statement/);
  });

  it("rejects types whose schema is not built yet", async () => {
    const { projectId } = await newProject(db);
    const r = await submitProposal(db, ctxFor(projectId, "VERITAS"), proposal("VERITAS", [create(1, "ExperimentPlan", { hypothesis: "A beats B" })]));
    expect(r).toMatchObject({ status: "rejected", step: 1 });
    expect(r.status === "rejected" && r.issues[0]!.code).toBe("type_not_available");
  });

  it("logs every outcome, so rejections are visible by step", async () => {
    const { projectId } = await newProject(db);
    await submitProposal(db, ctxFor(projectId, "GENESIS"), { nonsense: true });
    const { rows } = await db.query(`SELECT outcome, step FROM proposal_log WHERE project_id = $1`, [projectId]);
    expect(rows).toEqual([{ outcome: "rejected", step: 1 }]);
  });
});

describe("step 2: ownership", () => {
  it("rejects a type outside the engine's manifest, with no retry", async () => {
    const { projectId } = await newProject(db);
    const r = await submitProposal(db, ctxFor(projectId, "QUANTUM"), proposal("QUANTUM", [create(1, "Objective", OBJECTIVE)]));
    expect(r).toMatchObject({ status: "rejected", step: 2, retry: "none" });
  });

  it("rejects a proposal that claims to come from another engine", async () => {
    const { projectId } = await newProject(db);
    const r = await submitProposal(db, ctxFor(projectId, "VERITAS"), proposal("GENESIS", [create(1, "Assumption", {
      statement: "s", origin: "inferred_by_engine", status: "unverified", validation_note: null, impact_if_wrong: "low",
    })]));
    expect(r.status === "rejected" && r.issues[0]!.code).toBe("engine_mismatch");
  });

  it("protects fields owned by another writer (R2)", async () => {
    const { projectId } = await newProject(db);
    const nfr = { category: "performance", statement: "Pages load quickly.", metric: "p95 load time", target: "< 2 s", priority: "must" };
    const r = await submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [create(1, "NonFunctionalRequirement", nfr)]));
    expect(r.status === "rejected" && r.issues[0]!.code).toBe("field_not_owned");
    const ok = await submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [create(1, "NonFunctionalRequirement", { ...nfr, target: null })]));
    expect(ok.status).toBe("committed");
    // QUANTUM may set the target, and nothing else.
    const q = ctxFor(projectId, "QUANTUM");
    const upd = (payload: object) => proposal("QUANTUM", [{ op: "update", id: "NFR-001", base_version: 1, payload, provenance: inference, confidence: { level: "low", justification: "j" } }]);
    expect((await submitProposal(db, q, upd({ ...nfr, statement: "Changed." }))).status).toBe("rejected");
    expect((await submitProposal(db, q, upd(nfr))).status).toBe("committed");
  });

  it("lets only VERITAS validate an assumption another engine created (E9, R3)", async () => {
    const { projectId } = await newProject(db);
    const asm = { statement: "Students study on phones.", origin: "inferred_by_engine", status: "unverified", validation_note: null, impact_if_wrong: "medium" };
    await submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [create(1, "Assumption", asm)]));
    const upd = (eng: string, payload: object) =>
      submitProposal(db, ctxFor(projectId, eng), proposal(eng, [{ op: "update", id: "ASM-001", base_version: 1, payload, provenance: inference, confidence: { level: "low", justification: "j" } }]));
    expect((await upd("ATLAS", { ...asm, statement: "Changed." })).status).toBe("rejected");
    expect((await upd("VERITAS", { ...asm, statement: "Changed." })).status).toBe("rejected");
    expect((await upd("VERITAS", { ...asm, status: "validated", validation_note: "Survey data agrees." })).status).toBe("committed");
  });

  it("rejects links the engine does not create", async () => {
    const { projectId } = await newProject(db);
    await submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [create(1, "Problem", PROBLEM), create(2, "Objective", OBJECTIVE)]));
    const r = await submitProposal(db, ctxFor(projectId, "ATLAS"), proposal("ATLAS", [{ op: "link", link_type: "addresses", from: "OBJ-001", to: "PRB-001" }]));
    expect(r).toMatchObject({ status: "rejected", step: 2 });
  });

  it("lets only a section's owner write its narrative", async () => {
    const { projectId } = await newProject(db);
    const nar = (section: number) => create(1, "SectionNarrative", { section, text: "Text.", mentions: [], not_applicable: false, na_justification: null, depth: "basic", gaps_note: null });
    expect((await submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [nar(13)]))).status).toBe("rejected");
    expect((await submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [nar(2)]))).status).toBe("committed");
  });
});

describe("protection of user-confirmed content (Spec 3.3)", () => {
  it("makes an engine suggest instead of update, and applies an accepted suggestion", async () => {
    const { projectId } = await newProject(db);
    const g = ctxFor(projectId, "GENESIS");
    await submitProposal(db, g, proposal("GENESIS", [create(1, "Objective", OBJECTIVE)]));
    await confirmEntities(db, projectId, ["OBJ-001"], userActor("u"));
    const changed = { ...OBJECTIVE, statement: "Help students revise steadily all term" };
    const upd = await submitProposal(db, g, proposal("GENESIS", [
      { op: "update", id: "OBJ-001", base_version: 2, payload: changed, provenance: inference, confidence: { level: "low", justification: "j" } },
    ]));
    expect(upd.status === "rejected" && upd.issues[0]!.code).toBe("confirmed_requires_suggest");
    const sug = await submitProposal(db, g, proposal("GENESIS", [
      { op: "suggest", id: "OBJ-001", base_version: 2, payload: changed, reason: "The idea mentions all-term revision." },
    ]));
    expect(sug.status).toBe("committed");
    expect((await getEntity(db, projectId, "OBJ-001"))?.payload.statement).toBe(OBJECTIVE.statement);
    const [s] = await listSuggestions(db, projectId);
    await resolveSuggestion(db, projectId, s!.id, true, userActor("u"));
    const after = await getEntity(db, projectId, "OBJ-001");
    expect(after).toMatchObject({ status: "confirmed", version: 3 });
    expect(after?.payload.statement).toBe(changed.statement);
  });

  it("keeps fields the user edited out of an engine's reach", async () => {
    const { projectId } = await newProject(db);
    await submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [create(1, "Objective", OBJECTIVE)]));
    const edit = { ...OBJECTIVE, priority: "should" };
    const u = await submitProposal(db, ctxFor(projectId, "user"), proposal("user", [
      { op: "update", id: "OBJ-001", base_version: 1, payload: edit, provenance: { ...inference, kind: "user_stated" }, confidence: { level: "high", justification: "User edit." } },
    ]));
    expect(u.status).toBe("committed");
    const e = await getEntity(db, projectId, "OBJ-001");
    expect(e).toMatchObject({ status: "confirmed", user_edited_fields: ["priority"] });
  });
});

describe("field owners on confirmed entities (D27.10)", () => {
  const CTX = { name: null, one_line: null, purpose: "academic", deadline: null, team_size: 1, skill_level: "beginner", hours_per_week: null, monthly_budget: null, project_types: [], enabled_packs: [] };
  const user = (id: string) => ctxFor(id, "user");

  it("lets GENESIS fill its own fields on the user's context, but nothing else, and never what the user wrote", async () => {
    const { projectId } = await newProject(db);
    await submitProposal(db, user(projectId), proposal("user", [create(1, "ProjectContext", CTX, { ...inference, kind: "user_stated" })]));
    const ctxRow = await getEntity(db, projectId, "CTX-001");
    expect(ctxRow?.status).toBe("confirmed");
    expect(ctxRow?.user_edited_fields).not.toContain("project_types");
    const upd = (base: number, payload: object) =>
      submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [{ op: "update", id: "CTX-001", base_version: base, payload, provenance: inference, confidence: { level: "high", justification: "j" } }]));
    expect((await upd(1, { ...CTX, project_types: ["web_app"], name: "StudyMate" })).status).toBe("committed");
    expect((await upd(2, { ...CTX, project_types: ["web_app"], name: "StudyMate", purpose: "startup" })).status).toBe("rejected");
    // The user renames the project; from then on GENESIS can only suggest a name.
    await submitProposal(db, user(projectId), proposal("user", [{ op: "update", id: "CTX-001", base_version: 2, payload: { ...CTX, project_types: ["web_app"], name: "RevisePal" }, provenance: { ...inference, kind: "user_stated" }, confidence: { level: "high", justification: "j" } }]));
    const r = await upd(3, { ...CTX, project_types: ["web_app"], name: "StudyMate" });
    expect(r.status === "rejected" && r.issues.map((i) => i.code)).toContain("user_edited_requires_suggest");
  });
});

describe("step 3: evidence", () => {
  it("drops a claim marked as evidence with no stored excerpt, keeps the rest, and records why", async () => {
    const { projectId } = await newProject(db);
    const r = await submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [
      create(1, "Objective", OBJECTIVE),
      create(2, "Objective", { statement: "Beat every competitor on retention", priority: "should" }, { ...inference, kind: "evidence" }),
    ]));
    expect(r.status).toBe("committed");
    if (r.status !== "committed") return;
    expect(Object.keys(r.keys)).toEqual(["new:1"]);
    expect(r.dropped.map((d) => d.code)).toEqual(["unsupported_evidence"]);
    expect(r.questions).toHaveLength(1);
    const oq = await getEntity(db, projectId, r.questions[0]!);
    expect(oq?.payload.question).toMatch(/no stored evidence/);
  });
});

describe("step 4: boundary", () => {
  const code = Array.from({ length: 20 }, (_, i) => `  const x${i} = compute(${i});`).join("\n");
  const fr = FR(`The system shall schedule reviews.\n\`\`\`ts\n${code}\n\`\`\``);

  it("sends implementation-shaped output back once, then drops it with an OpenQuestion", async () => {
    const { projectId } = await newProject(db);
    const first = await submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [create(1, "FunctionalRequirement", { ...fr, statement: "Short." , rationale: fr.statement.slice(0, 400) })]));
    expect(first).toMatchObject({ status: "rejected", step: 4, retry: "regenerate" });
    const second = await submitProposal(
      db,
      ctxFor(projectId, "GENESIS", { boundaryRegenerations: 1 }),
      proposal("GENESIS", [create(1, "Objective", OBJECTIVE), create(2, "FunctionalRequirement", { ...fr, statement: "Short.", rationale: fr.statement.slice(0, 400) })]),
    );
    expect(second.status).toBe("committed");
    if (second.status !== "committed") return;
    expect(Object.keys(second.keys)).toEqual(["new:1"]);
    expect(second.questions).toHaveLength(1);
  });
});

describe("step 5: consistency", () => {
  it("rejects references to missing or wrong-type entities", async () => {
    const { projectId } = await newProject(db);
    const r = await submitProposal(db, ctxFor(projectId, "GENESIS"), proposal("GENESIS", [
      create(1, "Objective", OBJECTIVE),
      create(2, "ProcessingStep", { name: "P", description: "d", consumes: ["new:1"], produces: ["SOUT-009"], uses_ml: false }),
    ]));
    expect(r).toMatchObject({ status: "rejected", step: 5, retry: "repair" });
    expect(r.status === "rejected" && r.issues.map((i) => i.code).sort()).toEqual(["unknown_reference", "wrong_reference_type"]);
  });

  it("asks for a refresh when the entity moved on (optimistic concurrency)", async () => {
    const { projectId } = await newProject(db);
    const g = ctxFor(projectId, "GENESIS");
    await submitProposal(db, g, proposal("GENESIS", [create(1, "Objective", OBJECTIVE)]));
    const upd = (base: number, statement: string) =>
      submitProposal(db, g, proposal("GENESIS", [{ op: "update", id: "OBJ-001", base_version: base, payload: { ...OBJECTIVE, statement }, provenance: inference, confidence: { level: "low", justification: "j" } }]));
    expect((await upd(1, "First")).status).toBe("committed");
    expect(await upd(1, "Second")).toMatchObject({ status: "rejected", step: 5, retry: "refresh" });
  });

  it("allows only one active Problem", async () => {
    const { projectId } = await newProject(db);
    const g = ctxFor(projectId, "GENESIS");
    await submitProposal(db, g, proposal("GENESIS", [create(1, "Problem", PROBLEM)]));
    const second = await submitProposal(db, g, proposal("GENESIS", [create(1, "Problem", PROBLEM)]));
    expect(second.status === "rejected" && second.issues[0]!.code).toBe("cardinality");
    const replace = await submitProposal(db, g, proposal("GENESIS", [
      create(1, "Problem", { ...PROBLEM, statement: "A sharper statement." }),
      { op: "retire", id: "PRB-001", to: "superseded", replacement: "new:1", reason: "Sharper statement." },
    ]));
    expect(replace.status).toBe("committed");
    const rels = await listRelations(db, projectId, { linkTypes: ["supersedes"] });
    expect(rels.map((x) => `${x.from_key}>${x.to_key}`)).toEqual(["PRB-002>PRB-001"]);
  });

  it("drops creates beyond the active limit and asks about it, instead of truncating silently", async () => {
    const { projectId } = await newProject(db);
    const g = ctxFor(projectId, "GENESIS");
    for (let batch = 0; batch < 2; batch++) {
      const ops = Array.from({ length: 41 }, (_, i) => create(i + 1, "FunctionalRequirement", FR(`Requirement ${batch}-${i}.`)));
      await submitProposal(db, g, proposal("GENESIS", ops));
    }
    const frs = await listActive(db, projectId, ["FunctionalRequirement"]);
    expect(frs).toHaveLength(80);
    const oqs = await listActive(db, projectId, ["OpenQuestion"]);
    expect(oqs.map((q) => q.payload.question as string).some((q) => q.includes("limit of 80"))).toBe(true);
  });
});

describe("versions", () => {
  it("rebuilds the project as it was at any earlier version", async () => {
    const { projectId } = await newProject(db);
    const g = ctxFor(projectId, "GENESIS");
    await submitProposal(db, g, proposal("GENESIS", [create(1, "Objective", OBJECTIVE)]));
    await submitProposal(db, g, proposal("GENESIS", [{ op: "update", id: "OBJ-001", base_version: 1, payload: { ...OBJECTIVE, statement: "Revised" }, provenance: inference, confidence: { level: "low", justification: "j" } }]));
    await submitProposal(db, g, proposal("GENESIS", [create(1, "Problem", PROBLEM)]));
    const v1 = await listEntities(db, projectId, { atVersion: 1 });
    expect(v1.map((e) => [e.key, e.payload.statement])).toEqual([["OBJ-001", OBJECTIVE.statement]]);
    const v3 = await listEntities(db, projectId, { atVersion: 3 });
    expect(v3.map((e) => e.key)).toEqual(["OBJ-001", "PRB-001"]);
    expect((await entityHistory(db, projectId, "OBJ-001")).map((h) => h.version)).toEqual([1, 2]);
  });
});
