import { describe, expect, it } from "vitest";
import { abstractFromIndex, cleanText, dedupe, injectionHit, normalizeArxivId, normalizeDoi, parseArxivFeed, quoteOccurs, searchCategory, titleSimilarity } from "../src";
import { ARXIV_FEED, README_PLANNER, fakeWeb } from "./fixtures";

describe("the quote check", () => {
  const fetched = "Revision Scheduler builds a day-by-day study plan from exam dates and a list of topics.";
  it("keeps a verbatim quote, whatever the whitespace or typographic dashes", () => {
    expect(quoteOccurs("builds a day-by-day study plan from exam dates", fetched)).toBe(true);
    expect(quoteOccurs("builds  a day\u2011by\u2011day\nstudy plan from exam dates", fetched)).toBe(true);
  });
  it("discards a paraphrase, a changed word, a different case and a too-short quote", () => {
    expect(quoteOccurs("builds a daily study plan from exam dates", fetched)).toBe(false);
    expect(quoteOccurs("Builds a day-by-day study plan from exam dates", fetched)).toBe(false);
    expect(quoteOccurs("study plan", fetched)).toBe(false);
  });
});

describe("text helpers", () => {
  it("reduces a README to prose: no badges, code blocks or markup", () => {
    const t = cleanText(README_PLANNER);
    expect(t).not.toContain("shields.io");
    expect(t).not.toContain("npm install");
    expect(t).not.toContain("#");
    expect(t).toContain("It uses spaced repetition to bring weak topics back before the exam.");
  });
  it("normalises identifiers", () => {
    expect(normalizeDoi("https://doi.org/10.1000/ABC.1")).toBe("10.1000/abc.1");
    expect(normalizeDoi("not a doi")).toBeNull();
    expect(normalizeArxivId("http://arxiv.org/abs/2304.01234v2")).toBe("2304.01234");
  });
  it("rebuilds OpenAlex abstracts and parses arXiv feeds", () => {
    expect(abstractFromIndex({ world: [1], hello: [0] })).toBe("hello world");
    const [e] = parseArxivFeed(ARXIV_FEED);
    expect(e!.title).toBe("Personalised Revision Scheduling with Knowledge Tracing");
    expect(e!.authors).toEqual(["A. Researcher", "B. Scientist"]);
  });
  it("compares titles", () => {
    expect(titleSimilarity("Spaced Practice in University Classrooms: A Review", "spaced practice in university classrooms - a review")).toBe(1);
    expect(titleSimilarity("Spaced practice", "Deep reinforcement learning for robots")).toBe(0);
  });
  it("flags instructions hidden in fetched text", () => {
    expect(injectionHit(README_PLANNER)).toMatch(/ignore previous instructions/i);
    expect(injectionHit("A planner for exam revision.")).toBeNull();
  });
});

describe("searching a category", () => {
  it("open source: GitHub repositories with their README and signals", async () => {
    const web = fakeWeb();
    const r = await searchCategory("open_source", ["exam revision planner"], { fetcher: web.fetcher });
    expect(r.adapters).toEqual([{ name: "github", status: "ok", note: null }]);
    expect(r.candidates.map((c) => c.title)).toEqual(["other/flashdeck", "someone/revision-scheduler"]);
    const planner = r.candidates.find((c) => c.title === "someone/revision-scheduler")!;
    expect(planner.signals).toMatchObject({ stars: 420, license: "MIT", last_activity: "2026-10-01" });
    expect(planner.resolution).toBe("not_applicable");
    expect(planner.location).toBe("README");
    expect(web.requests.every((u) => !u.includes("revise"))).toBe(true);
  });

  it("academic: merges duplicates, keeps resolved citations and drops an unresolvable DOI", async () => {
    const web = fakeWeb();
    const log: { outcome: string; note: string | null }[] = [];
    const r = await searchCategory("academic", ["spaced repetition exam revision"], { fetcher: web.fetcher, log: (e) => log.push(e) });
    expect(r.candidates.map((c) => c.title).sort()).toEqual(["Personalised Revision Scheduling with Knowledge Tracing", "Spaced Practice in University Classrooms: A Review"]);
    expect(r.candidates.every((c) => c.resolution === "resolved")).toBe(true);
    expect(log.some((e) => e.outcome === "duplicate")).toBe(true);
    expect(log.find((e) => e.outcome === "dropped_unresolved")?.note).toMatch(/was not found at Crossref/);
    expect(r.resolverDown).toBe(false);
  });

  it("reports unreachable sources and an unreachable citation registry, instead of failing", async () => {
    const web = fakeWeb({ blocked: ["api.openalex.org", "api.semanticscholar.org", "api.crossref.org"] });
    const r = await searchCategory("academic", ["spaced repetition", "exam scheduling"], { fetcher: web.fetcher });
    expect(r.adapters.find((a) => a.name === "openalex")!.status).toBe("unavailable");
    expect(r.adapters.find((a) => a.name === "arxiv")!.status).toBe("ok");
    // arXiv's own records need no registry; the rest could not be resolved.
    expect(r.candidates.map((c) => c.adapter)).toEqual(["arxiv"]);
    // A blocked source is tried once, not once per query.
    expect(web.requests.filter((u) => u.includes("openalex")).length).toBe(1);
  });

  it("a rate-limited source counts as failed, not unavailable", async () => {
    const web = fakeWeb({ rateLimited: ["api.github.com"] });
    const r = await searchCategory("open_source", ["exam revision planner"], { fetcher: web.fetcher });
    expect(r.adapters[0]!.status).toBe("failed");
    expect(r.adapters[0]!.note).toMatch(/429/);
    expect(r.candidates).toEqual([]);
  });

  it("dedupe keeps identifiers from both records", () => {
    const base = { category: "academic" as const, adapter: "x", query: "q", source_type: "peer_reviewed" as const, authors: [], year: 2020, venue: null, resolution: "unresolved" as const, signals: { citations: null, stars: null, last_activity: null, license: null, downloads: null }, text: "t", location: "abstract" };
    const out = dedupe([
      { ...base, title: "A Study of Spacing", url: "https://a.org/1", doi: "10.1/x", arxiv_id: null },
      { ...base, title: "A study of spacing", url: "https://arxiv.org/abs/2101.00001", doi: null, arxiv_id: "2101.00001" },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ doi: "10.1/x", arxiv_id: "2101.00001" });
  });
});
