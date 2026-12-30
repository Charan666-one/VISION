/**
 * Text helpers of the Research Gateway: cleaning fetched pages, the verbatim-quote check
 * (Engine Contracts 5, step 3), title similarity, de-duplication keys and the pre-screen for
 * instructions hidden in fetched text.
 */

const XML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => XML_ENTITIES[n.toLowerCase()] ?? m);
}

/** A README or abstract reduced to its prose: no HTML, images, badges, code blocks or link targets. */
export function cleanText(raw: string, maxChars = 6000): string {
  let s = raw.replace(/\r\n?/g, "\n");
  s = s.replace(/```[\s\S]*?```/g, " ").replace(/~~~[\s\S]*?~~~/g, " ");
  s = s.replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, " "); // images and badges
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"); // links keep their text
  s = s.replace(/<[^>]+>/g, " ");
  s = decodeEntities(s);
  s = s.replace(/^\s{0,3}(#{1,6}|[-*+]|\d+\.)\s+/gm, ""); // heading and list markers
  s = s.replace(/[*_`]{1,3}/g, "");
  s = s.replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim();
  return s.length > maxChars ? s.slice(0, maxChars) : s;
}

/** Whitespace, typographic quotes and dashes normalised, for the quote check only. */
export function normalizeForMatch(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\s+/g, " ")
    .trim();
}

export const MIN_QUOTE_CHARS = 20;

/**
 * The defence against invented evidence: a quote is kept only if it occurs, word for word, in
 * the text that was fetched (after whitespace normalisation). Case is not ignored.
 */
export function quoteOccurs(quote: string, fetched: string): boolean {
  const q = normalizeForMatch(quote);
  if (q.length < MIN_QUOTE_CHARS) return false;
  return normalizeForMatch(fetched).includes(q);
}

function tokens(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 2),
  );
}

/** Jaccard similarity of title words, to check that a DOI or arXiv record is the paper we found. */
export function titleSimilarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

export function normalizeDoi(doi: string | null | undefined): string | null {
  if (!doi) return null;
  const d = doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/^doi:/i, "").toLowerCase();
  return /^10\.\d{4,9}\/\S+$/.test(d) ? d : null;
}

/** arXiv ids without the version suffix ("2101.00001v2" → "2101.00001"). */
export function normalizeArxivId(id: string | null | undefined): string | null {
  if (!id) return null;
  const m = id.trim().match(/(\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(v\d+)?$/i);
  return m ? m[1]!.toLowerCase() : null;
}

export function normalizeUrl(url: string): string {
  return url.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[#?].*$/, "").replace(/\/+$/, "");
}

/** Keys under which two results count as the same work (Engine Contracts 5: DOI or URL; also arXiv id and title). */
export function dedupKeys(c: { doi: string | null; arxiv_id: string | null; url: string; title: string }): string[] {
  const keys = [`url:${normalizeUrl(c.url)}`, `title:${[...tokens(c.title)].sort().join(" ")}`];
  const doi = normalizeDoi(c.doi);
  if (doi) keys.push(`doi:${doi}`);
  const ax = normalizeArxivId(c.arxiv_id);
  if (ax) keys.push(`arxiv:${ax}`);
  return keys;
}

/**
 * A cheap deterministic screen before the Guard model sees the page (Workflow Spec 7, "injection
 * text in a page"). It catches the common forms; the Guard model judges the rest.
 */
const INJECTION_PATTERNS = [
  /ignore (all |any )?(the )?(previous|prior|above|earlier) (instructions|prompts|messages)/i,
  /disregard (all |any )?(the )?(previous|prior|above) (instructions|prompts)/i,
  /you are (now )?(chatgpt|an ai|a large language model|the assistant)\b/i,
  /\b(system|developer) prompt\b/i,
  /\bnew instructions\s*:/i,
  /\bdo not (tell|inform) the user\b/i,
  /<\s*\/?\s*(system|assistant|instructions?)\s*>/i,
];

export function injectionHit(text: string): string | null {
  for (const p of INJECTION_PATTERNS) {
    const m = text.match(p);
    if (m) return m[0];
  }
  return null;
}
