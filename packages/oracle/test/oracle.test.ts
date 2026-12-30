import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbMeter, drain, getWorkflow, listActive, type Db } from "@vision/core";
import { DEFAULT_TIERS, ModelGateway, type Transport } from "@vision/gateway";
import { genesisHandlers } from "@vision/genesis";
import { quoteOccurs } from "@vision/research";
import { cognitoHandlers } from "@vision/cognito";
import { freshDb } from "../../core/test/helpers";
import { fakeModel } from "../../genesis/test/script";
import { projectAtResearch } from "../../genesis/test/flow";
import { COGNITO_SCRIPT } from "../../cognito/test/script";
import { fakeWeb } from "../../research/test/fixtures";
import { cleanQueries, oracleHandlers } from "../src";
import { ORACLE_SCRIPT } from "./script";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await freshDb()));
afterAll(async () => close());

const gw = (t: Transport) => new ModelGateway({ tiers: DEFAULT_TIERS, meter: dbMeter(db), budgetUsd: 1, transport: t, sleep: async () => {} });

async function runResearch(web: ReturnType<typeof fakeWeb>) {
  const { transport, calls } = fakeModel({ ...COGNITO_SCRIPT, ...ORACLE_SCRIPT });
  const g = gw(transport);
  const { projectId } = await projectAtResearch(db, genesisHandlers(g));
  calls.length = 0;
  await drain(db, "w1", { ...genesisHandlers(g), ...cognitoHandlers(g), ...oracleHandlers(g, { fetcher: web.fetcher }) });
  const active = await listActive(db, projectId);
  return { projectId, calls, active, of: (t: string) => active.filter((e) => e.type === t) };
}

describe("ORACLE in Research", () => {
  it("keeps only screened, relevant sources with verified quotes, synthesises from them, records coverage and §9", async () => {
    const web = fakeWeb();
    const { projectId, calls, of } = await runResearch(web);
    expect(calls.filter((c) => c.startsWith("oracle_"))).toEqual(["oracle_queries", "oracle_guard", "oracle_read", "oracle_solutions", "oracle_approaches", "oracle_narrative"]);

    // Queries are cleaned keyword lists; the idea text is never sent anywhere.
    expect(web.requests.some((u) => u.includes("study+scheduling+students") || u.includes("study%20scheduling%20students"))).toBe(true);
    expect(web.requests.every((u) => !u.toLowerCase().includes("lecture") && !u.includes("alone"))).toBe(true);

    // The README with hidden instructions is dropped before any model reads it.
    const titles = of("Source").map((s) => s.payload.title).sort();
    expect(titles).toEqual(["Personalised Revision Scheduling with Knowledge Tracing", "Spaced Practice in University Classrooms: A Review", "other/flashdeck"]);
    const { rows: drops } = await db.query(`SELECT outcome, url, note FROM research_log WHERE project_id = $1 AND outcome LIKE 'dropped%'`, [projectId]);
    expect(drops.find((d) => d.url.includes("revision-scheduler"))).toMatchObject({ outcome: "dropped_guard" });
    expect(drops.find((d) => d.url.includes("fake.404"))).toMatchObject({ outcome: "dropped_unresolved" });

    // CORE derives the credibility tier; scholarly sources are resolved.
    const tier = (t: string) => of("Source").find((s) => s.payload.title === t)!.payload;
    expect(tier("Spaced Practice in University Classrooms: A Review")).toMatchObject({ source_type: "peer_reviewed", credibility_tier: 1, resolution: "resolved", doi: "10.1000/spacing.2020.1" });
    expect(tier("other/flashdeck")).toMatchObject({ source_type: "open_source_repo", credibility_tier: 2, resolution: "not_applicable" });

    // Every stored quote occurs in the text that was fetched; the invented quotes are gone.
    const { rows: kept } = await db.query(`SELECT source_key, content FROM research_log WHERE project_id = $1 AND outcome = 'kept'`, [projectId]);
    const content = new Map(kept.map((k) => [k.source_key, k.content as string]));
    const excerpts = of("SourceExcerpt");
    expect(excerpts).toHaveLength(3);
    for (const e of excerpts) expect(quoteOccurs(e.payload.quote as string, content.get(e.payload.source as string)!)).toBe(true);
    expect(excerpts.some((e) => String(e.payload.quote).includes("doubles"))).toBe(false);

    // Synthesis rests on stored excerpts only.
    const exs = of("ExistingSolution");
    expect(exs.map((e) => e.payload.name)).toEqual(["Flashdeck"]);
    expect(exs[0]!.provenance.kind).toBe("evidence");
    expect(exs[0]!.payload.kind).toBe(of("Source").find((s) => s.key === excerpts.find((x) => x.key === exs[0]!.provenance.excerpt_refs[0])!.payload.source)!.payload.source_type === "open_source_repo" ? "open_source" : "academic");
    expect(of("Approach")).toHaveLength(1);
    expect(of("Limitation").map((l) => l.payload.applies_to).sort()).toEqual(["APR-001", "EXS-001"]);

    // Coverage for all three categories (G12); commercial is honestly not searched.
    const cov = Object.fromEntries(of("ResearchCoverage").map((c) => [c.payload.category, c.payload]));
    expect(cov.academic).toMatchObject({ status: "complete", result_count: 2, no_evidence_found: false });
    expect(cov.open_source).toMatchObject({ status: "complete", result_count: 1 });
    expect(cov.commercial).toMatchObject({ status: "failed", result_count: 0 });
    expect(String(cov.commercial!.failure_note)).toMatch(/Not searched/);

    const s9 = of("SectionNarrative").find((n) => n.payload.section === 9)!;
    expect(s9.payload.mentions).toEqual(["EXS-001", "APR-001"]);
    expect(s9.payload.gaps_note).toMatch(/commercial research missing/);

    // Both Research engines ran, so the project moves on to Validate (which waits for VERITAS).
    expect((await getWorkflow(db, projectId))!.state).toBe("Validate");
  });

  it("an unreachable source is recorded as a gap, not hidden", async () => {
    const web = fakeWeb({ blocked: ["api.openalex.org", "api.semanticscholar.org", "export.arxiv.org", "api.crossref.org"] });
    const { of } = await runResearch(web);
    const cov = Object.fromEntries(of("ResearchCoverage").map((c) => [c.payload.category, c.payload]));
    expect(cov.academic).toMatchObject({ status: "failed", result_count: 0, no_evidence_found: false });
    expect(String(cov.academic!.failure_note)).toMatch(/openalex: not reachable/);
    expect(cov.open_source).toMatchObject({ status: "complete", result_count: 1 });
    expect(of("Source").every((s) => s.payload.source_type === "open_source_repo")).toBe(true);
  });

  it("cleans queries into short keyword lists", () => {
    expect(cleanQueries(['"Spaced repetition" AND exams', "spaced repetition and exams", "a", "one two three four five six seven"])).toEqual(["spaced repetition exams", "one two three four five six"]);
  });
});
