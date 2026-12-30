import { ADAPTERS, HttpError, get, parseArxivFeed } from "./adapters";
import { dedupKeys, normalizeArxivId, normalizeDoi, titleSimilarity } from "./text";
import type { Adapter, AdapterStatus, Candidate, Category, Fetcher, SearchResult } from "./types";

/**
 * The Research Gateway (Architecture 4, D11): runs the keyword queries against the free sources,
 * resolves scholarly citations, removes duplicates and keeps the strongest results per category.
 * Every step is reported to `log`, so what was searched, fetched or dropped is auditable.
 */

export interface LogEntry {
  adapter: string;
  kind: "search" | "fetch";
  query: string | null;
  url: string | null;
  outcome: "ok" | "failed" | "unavailable" | "duplicate" | "dropped_unresolved";
  note: string | null;
}

export interface CategoryReport {
  category: Exclude<Category, "commercial">;
  queries: string[];
  /** Per adapter: did every search succeed, did some fail, was the source unreachable. */
  adapters: { name: string; status: AdapterStatus; note: string | null }[];
  /** True when the citation resolver could not be reached for some scholarly result. */
  resolverDown: boolean;
  candidates: Candidate[];
}

/** Similarity a DOI's or arXiv record's title must reach to count as the same paper. */
const SAME_TITLE = 0.5;

export class CitationResolver {
  private cache = new Map<string, "resolved" | "mismatch" | "not_found" | "unavailable">();
  constructor(private fetcher: Fetcher, private signal?: AbortSignal) {}

  /** Crossref confirms the DOI exists and belongs to a paper with this title. */
  async doi(doi: string, title: string): Promise<"resolved" | "mismatch" | "not_found" | "unavailable"> {
    const key = `doi:${doi}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    let r: "resolved" | "mismatch" | "not_found" | "unavailable";
    try {
      const res = await get(this.fetcher, `https://api.crossref.org/works/${encodeURIComponent(doi)}`, "application/json", this.signal);
      if (res.status === 404) r = "not_found";
      else if (!res.ok) r = "unavailable";
      else {
        const body = (await res.json()) as { message?: { title?: string[] } };
        r = titleSimilarity(body.message?.title?.[0] ?? "", title) >= SAME_TITLE ? "resolved" : "mismatch";
      }
    } catch (err) {
      if (this.signal?.aborted) throw err;
      r = "unavailable";
    }
    this.cache.set(key, r);
    return r;
  }

  /** arXiv confirms the identifier exists and belongs to a paper with this title. */
  async arxiv(id: string, title: string): Promise<"resolved" | "mismatch" | "not_found" | "unavailable"> {
    const key = `arxiv:${id}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    let r: "resolved" | "mismatch" | "not_found" | "unavailable";
    try {
      const res = await get(this.fetcher, `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}`, "application/atom+xml", this.signal);
      if (!res.ok) r = "unavailable";
      else {
        const entry = parseArxivFeed(await res.text()).find((e) => normalizeArxivId(e.id) === id);
        r = !entry ? "not_found" : titleSimilarity(entry.title, title) >= SAME_TITLE ? "resolved" : "mismatch";
      }
    } catch (err) {
      if (this.signal?.aborted) throw err;
      r = "unavailable";
    }
    this.cache.set(key, r);
    return r;
  }

  /**
   * D11 and gate G13: a peer-reviewed or preprint source is kept only with an identifier that a
   * registry confirmed. Peer-reviewed work needs its DOI; a preprint needs its DOI or arXiv id.
   */
  async resolve(c: Candidate): Promise<{ ok: boolean; unavailable: boolean; note: string | null }> {
    if (c.resolution === "resolved" || c.resolution === "not_applicable") return { ok: true, unavailable: false, note: null };
    const doi = normalizeDoi(c.doi);
    const ax = normalizeArxivId(c.arxiv_id);
    let unavailable = false;
    if (doi) {
      const r = await this.doi(doi, c.title);
      if (r === "resolved") return { ok: true, unavailable: false, note: null };
      if (r === "unavailable") unavailable = true;
      else if (!ax || c.source_type === "peer_reviewed") return { ok: false, unavailable: false, note: `DOI ${doi} ${r === "mismatch" ? "belongs to a different title" : "was not found"} at Crossref` };
    }
    if (ax && c.source_type === "preprint") {
      const r = await this.arxiv(ax, c.title);
      if (r === "resolved") return { ok: true, unavailable: false, note: null };
      if (r === "unavailable") unavailable = true;
      else return { ok: false, unavailable: false, note: `arXiv ${ax} ${r === "mismatch" ? "belongs to a different title" : "was not found"}` };
    }
    if (!doi && !ax) return { ok: false, unavailable: false, note: "no DOI or arXiv identifier" };
    return { ok: false, unavailable, note: unavailable ? "the citation registry could not be reached" : "could not be resolved" };
  }
}

/** Adapters with a single "most useful first" score per category. */
function score(c: Candidate, now = new Date()): number {
  const recent = (iso: string | null, years: number) => (iso ? now.getTime() - new Date(iso).getTime() < years * 365 * 86_400_000 : false);
  if (c.category === "open_source") return Math.log10(1 + (c.signals.stars ?? 0)) + (recent(c.signals.last_activity, 2) ? 0.5 : 0);
  const cites = Math.log10(1 + (c.signals.citations ?? 0));
  return cites + (c.year && now.getFullYear() - c.year <= 5 ? 0.5 : 0) + (c.source_type === "peer_reviewed" ? 0.25 : 0);
}

/** Merges duplicates: the record with an identifier and more signals wins. */
export function dedupe(cands: Candidate[], log?: (e: LogEntry) => void): Candidate[] {
  const kept: Candidate[] = [];
  const index = new Map<string, number>();
  const richness = (c: Candidate) => (c.doi ? 2 : 0) + (c.arxiv_id ? 1 : 0) + (c.signals.citations ?? 0 ? 1 : 0) + (c.source_type === "peer_reviewed" ? 1 : 0) + c.text.length / 10_000;
  for (const c of cands) {
    const keys = dedupKeys(c);
    const hit = keys.map((k) => index.get(k)).find((i) => i !== undefined);
    if (hit === undefined) {
      keys.forEach((k) => index.set(k, kept.length));
      kept.push(c);
      continue;
    }
    const prev = kept[hit]!;
    const [winner, loser] = richness(c) > richness(prev) ? [c, prev] : [prev, c];
    // Keep the stronger record, but never lose an identifier the other one had.
    kept[hit] = { ...winner, doi: winner.doi ?? loser.doi, arxiv_id: winner.arxiv_id ?? loser.arxiv_id };
    keys.forEach((k) => index.set(k, hit));
    log?.({ adapter: loser.adapter, kind: "search", query: loser.query, url: loser.url, outcome: "duplicate", note: `same work as ${winner.url}` });
  }
  return kept;
}

export interface SearchOptions {
  fetcher: Fetcher;
  /** Results asked from each adapter for each query. */
  perQuery?: number;
  /** Results kept per category after ranking. */
  keepPerCategory?: number;
  adapters?: readonly Adapter[];
  signal?: AbortSignal;
  log?: (e: LogEntry) => void;
}

/** Runs one category's queries on its adapters, then resolves, de-duplicates and ranks the results. */
export async function searchCategory(category: Exclude<Category, "commercial">, queries: string[], o: SearchOptions): Promise<CategoryReport> {
  const adapters = (o.adapters ?? ADAPTERS).filter((a) => a.category === category);
  const results: SearchResult[] = [];
  for (const a of adapters) {
    for (const q of queries) {
      const r = await a.search(q, o.perQuery ?? 5, o.fetcher, o.signal);
      results.push(r);
      o.log?.({ adapter: a.name, kind: "search", query: q, url: null, outcome: r.status, note: r.note ?? `${r.candidates.length} results` });
      // An unreachable source stays unreachable for the rest of the run.
      if (r.status === "unavailable") break;
    }
  }
  const status = (name: string) => {
    const rs = results.filter((r) => r.adapter === name);
    const st: AdapterStatus = rs.every((r) => r.status === "ok") ? "ok" : rs.some((r) => r.status === "unavailable") ? "unavailable" : "failed";
    return { name, status: st, note: rs.find((r) => r.note && r.status !== "ok")?.note ?? null };
  };

  const unique = dedupe(results.flatMap((r) => r.candidates), o.log);
  const resolver = new CitationResolver(o.fetcher, o.signal);
  let resolverDown = false;
  const resolved: Candidate[] = [];
  for (const c of unique.sort((a, b) => score(b) - score(a))) {
    if (resolved.length >= (o.keepPerCategory ?? 6)) break;
    const r = await resolver.resolve(c);
    if (!r.ok) {
      if (r.unavailable) resolverDown = true;
      o.log?.({ adapter: c.adapter, kind: "search", query: c.query, url: c.url, outcome: "dropped_unresolved", note: r.note });
      continue;
    }
    resolved.push({ ...c, resolution: c.resolution === "not_applicable" ? "not_applicable" : "resolved" });
  }
  return { category, queries, adapters: adapters.map((a) => status(a.name)), resolverDown, candidates: resolved };
}

export { HttpError };
