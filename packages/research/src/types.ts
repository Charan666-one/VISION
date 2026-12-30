import type { ResearchPayloads } from "@vision/model";

/** The fetch the gateway uses: global fetch in the product, a scripted one in tests. */
export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export type Category = "academic" | "open_source" | "commercial";
export type SourceType = ResearchPayloads.SourceType;

/** One search result, with the text that quotes are checked against. Nothing here is model output. */
export interface Candidate {
  category: Exclude<Category, "commercial">;
  adapter: string;
  query: string;
  source_type: SourceType;
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  url: string;
  doi: string | null;
  arxiv_id: string | null;
  resolution: "resolved" | "not_applicable" | "unresolved";
  signals: { citations: number | null; stars: number | null; last_activity: string | null; license: string | null; downloads: number | null };
  /** The fetched text (abstract, README). Quotes must occur in it. */
  text: string;
  /** Where the text came from in the source ("abstract", "README"). */
  location: string;
}

export type AdapterStatus = "ok" | "failed" | "unavailable";

export interface SearchResult {
  adapter: string;
  query: string;
  status: AdapterStatus;
  note: string | null;
  candidates: Candidate[];
}

export interface Adapter {
  name: string;
  category: Exclude<Category, "commercial">;
  search(query: string, limit: number, fetcher: Fetcher, signal?: AbortSignal): Promise<SearchResult>;
}
