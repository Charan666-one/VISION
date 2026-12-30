import { cleanText, decodeEntities, normalizeArxivId, normalizeDoi } from "./text";
import type { Adapter, AdapterStatus, Candidate, Fetcher, SearchResult } from "./types";

/**
 * Search adapters for the free sources of the first milestones (D11, D20): GitHub for open
 * source; OpenAlex, Semantic Scholar and arXiv for academic work. Requests carry only the
 * keyword query, never the user's idea text, and a generic client name (no personal details).
 */

export const USER_AGENT = "PROJECT-VISION-research/0.1";
const TIMEOUT_MS = 20_000;

export class HttpError extends Error {
  constructor(public status: AdapterStatus, message: string) {
    super(message);
  }
}

/** A GET with a timeout. Network failures (including a host the network does not allow) are "unavailable". */
export async function get(fetcher: Fetcher, url: string, accept: string, signal?: AbortSignal): Promise<Response> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const s = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetcher(url, { headers: { Accept: accept, "User-Agent": USER_AGENT }, signal: s });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new HttpError("unavailable", `could not reach ${new URL(url).host}: ${(err as Error).message}`);
  }
  if (res.status === 429) throw new HttpError("failed", `${new URL(url).host} is rate-limiting requests (429)`);
  if (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0") throw new HttpError("failed", `${new URL(url).host} rate limit reached`);
  if (res.status >= 500) throw new HttpError("failed", `${new URL(url).host} answered ${res.status}`);
  return res;
}

async function getJson<T>(fetcher: Fetcher, url: string, signal?: AbortSignal, accept = "application/json"): Promise<T> {
  const res = await get(fetcher, url, accept, signal);
  if (!res.ok) throw new HttpError("failed", `${new URL(url).host} answered ${res.status}`);
  return (await res.json()) as T;
}

function wrap(name: string, query: string, run: () => Promise<Candidate[]>): Promise<SearchResult> {
  return run().then(
    (candidates) => ({ adapter: name, query, status: "ok" as const, note: null, candidates }),
    (err) => {
      if (err instanceof HttpError) return { adapter: name, query, status: err.status, note: err.message, candidates: [] };
      if ((err as Error).name === "AbortError") throw err;
      return { adapter: name, query, status: "failed" as const, note: (err as Error).message.slice(0, 200), candidates: [] };
    },
  );
}

const nullSignals = () => ({ citations: null, stars: null, last_activity: null, license: null, downloads: null });

// ---------------------------------------------------------------- GitHub (open source)

interface GhRepo {
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  pushed_at: string | null;
  created_at: string | null;
  fork: boolean;
  owner: { login: string };
  license: { spdx_id: string | null; name: string | null } | null;
}

export const github: Adapter = {
  name: "github",
  category: "open_source",
  search: (query, limit, fetcher, signal) =>
    wrap("github", query, async () => {
      const q = encodeURIComponent(`${query} fork:false`);
      const data = await getJson<{ items: GhRepo[] }>(fetcher, `https://api.github.com/search/repositories?q=${q}&per_page=${limit}`, signal, "application/vnd.github+json");
      const out: Candidate[] = [];
      for (const r of (data.items ?? []).slice(0, limit)) {
        let readme = "";
        try {
          const res = await get(fetcher, `https://api.github.com/repos/${r.full_name}/readme`, "application/vnd.github.raw", signal);
          if (res.ok) readme = await res.text();
        } catch (err) {
          if (signal?.aborted) throw err;
        }
        const text = cleanText([r.description ?? "", readme].filter(Boolean).join("\n"));
        if (text.length < 40) continue;
        const license = r.license?.spdx_id && r.license.spdx_id !== "NOASSERTION" ? r.license.spdx_id : null;
        out.push({
          category: "open_source", adapter: "github", query, source_type: "open_source_repo",
          title: r.full_name, authors: [r.owner.login], year: r.created_at ? Number(r.created_at.slice(0, 4)) : null, venue: "GitHub",
          url: r.html_url, doi: null, arxiv_id: null, resolution: "not_applicable",
          signals: { ...nullSignals(), stars: r.stargazers_count, last_activity: r.pushed_at?.slice(0, 10) ?? null, license },
          text, location: readme ? "README" : "repository description",
        });
      }
      return out;
    }),
};

// ---------------------------------------------------------------- OpenAlex (academic)

interface OaWork {
  id: string;
  doi: string | null;
  title: string | null;
  display_name?: string | null;
  publication_year: number | null;
  type: string | null;
  cited_by_count: number | null;
  authorships: { author: { display_name: string } }[];
  primary_location: { source: { display_name: string | null } | null; landing_page_url: string | null } | null;
  abstract_inverted_index: Record<string, number[]> | null;
  ids?: { doi?: string; arxiv?: string };
}

/** OpenAlex stores abstracts as word → positions. */
export function abstractFromIndex(idx: Record<string, number[]> | null): string {
  if (!idx) return "";
  const words: string[] = [];
  for (const [w, positions] of Object.entries(idx)) for (const p of positions) words[p] = w;
  return words.filter((w) => w !== undefined).join(" ");
}

const PEER_REVIEWED = new Set(["article", "journal-article", "proceedings-article", "book-chapter", "review", "letter"]);

export const openalex: Adapter = {
  name: "openalex",
  category: "academic",
  search: (query, limit, fetcher, signal) =>
    wrap("openalex", query, async () => {
      const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}&filter=has_abstract:true`;
      const data = await getJson<{ results: OaWork[] }>(fetcher, url, signal);
      const out: Candidate[] = [];
      for (const w of data.results ?? []) {
        const title = (w.title ?? w.display_name ?? "").trim();
        const text = cleanText(abstractFromIndex(w.abstract_inverted_index), 4000);
        if (!title || text.length < 80) continue;
        const arxiv = normalizeArxivId(w.ids?.arxiv ?? null);
        const isPreprint = w.type === "preprint" || w.type === "posted-content";
        if (!isPreprint && !PEER_REVIEWED.has(w.type ?? "")) continue;
        const doi = normalizeDoi(w.doi);
        out.push({
          category: "academic", adapter: "openalex", query, source_type: isPreprint ? "preprint" : "peer_reviewed",
          title, authors: w.authorships.slice(0, 20).map((a) => a.author.display_name).filter(Boolean),
          year: w.publication_year, venue: w.primary_location?.source?.display_name ?? null,
          url: doi ? `https://doi.org/${doi}` : (w.primary_location?.landing_page_url ?? w.id),
          doi, arxiv_id: arxiv, resolution: "unresolved",
          signals: { ...nullSignals(), citations: w.cited_by_count ?? null }, text, location: "abstract",
        });
      }
      return out;
    }),
};

// ---------------------------------------------------------------- Semantic Scholar (academic)

interface S2Paper {
  paperId: string;
  title: string | null;
  abstract: string | null;
  year: number | null;
  venue: string | null;
  url: string | null;
  citationCount: number | null;
  authors: { name: string }[];
  externalIds: { DOI?: string; ArXiv?: string } | null;
  publicationTypes: string[] | null;
}

export const semanticScholar: Adapter = {
  name: "semantic_scholar",
  category: "academic",
  search: (query, limit, fetcher, signal) =>
    wrap("semantic_scholar", query, async () => {
      const fields = "title,abstract,year,venue,url,citationCount,authors,externalIds,publicationTypes";
      const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${limit}&fields=${fields}`;
      const data = await getJson<{ data?: S2Paper[] }>(fetcher, url, signal);
      const out: Candidate[] = [];
      for (const p of data.data ?? []) {
        const text = cleanText(p.abstract ?? "", 4000);
        if (!p.title || text.length < 80) continue;
        const doi = normalizeDoi(p.externalIds?.DOI);
        const arxiv = normalizeArxivId(p.externalIds?.ArXiv);
        const isPreprint = !doi && !!arxiv;
        out.push({
          category: "academic", adapter: "semantic_scholar", query, source_type: isPreprint ? "preprint" : "peer_reviewed",
          title: p.title.trim(), authors: p.authors.slice(0, 20).map((a) => a.name),
          year: p.year, venue: p.venue || null,
          url: doi ? `https://doi.org/${doi}` : arxiv ? `https://arxiv.org/abs/${arxiv}` : (p.url ?? `https://www.semanticscholar.org/paper/${p.paperId}`),
          doi, arxiv_id: arxiv, resolution: "unresolved",
          signals: { ...nullSignals(), citations: p.citationCount ?? null }, text, location: "abstract",
        });
      }
      return out;
    }),
};

// ---------------------------------------------------------------- arXiv (academic, preprints)

export interface ArxivEntry {
  id: string;
  title: string;
  summary: string;
  authors: string[];
  published: string | null;
  doi: string | null;
}

export function parseArxivFeed(xml: string): ArxivEntry[] {
  const tag = (block: string, name: string) => block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? null;
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, b]) => ({
    id: (tag(b!, "id") ?? "").trim(),
    title: decodeEntities((tag(b!, "title") ?? "").replace(/\s+/g, " ").trim()),
    summary: decodeEntities((tag(b!, "summary") ?? "").replace(/\s+/g, " ").trim()),
    authors: [...b!.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)].map((m) => decodeEntities(m[1]!.trim())),
    published: tag(b!, "published")?.trim() ?? null,
    doi: tag(b!, "arxiv:doi")?.trim() ?? null,
  }));
}

export const arxiv: Adapter = {
  name: "arxiv",
  category: "academic",
  search: (query, limit, fetcher, signal) =>
    wrap("arxiv", query, async () => {
      const terms = query.split(/\s+/).filter(Boolean).map((t) => `all:${encodeURIComponent(t)}`).join("+AND+");
      const res = await get(fetcher, `https://export.arxiv.org/api/query?search_query=${terms}&max_results=${limit}`, "application/atom+xml", signal);
      if (!res.ok) throw new HttpError("failed", `export.arxiv.org answered ${res.status}`);
      const out: Candidate[] = [];
      for (const e of parseArxivFeed(await res.text())) {
        const id = normalizeArxivId(e.id);
        const text = cleanText(e.summary, 4000);
        if (!id || !e.title || text.length < 80) continue;
        out.push({
          category: "academic", adapter: "arxiv", query, source_type: "preprint",
          title: e.title, authors: e.authors.slice(0, 20), year: e.published ? Number(e.published.slice(0, 4)) : null, venue: "arXiv",
          url: `https://arxiv.org/abs/${id}`, doi: normalizeDoi(e.doi), arxiv_id: id,
          // The record came from arXiv itself, so the identifier is real.
          resolution: "resolved",
          signals: nullSignals(), text, location: "abstract",
        });
      }
      return out;
    }),
};

export const ADAPTERS: readonly Adapter[] = [github, openalex, semanticScholar, arxiv];
