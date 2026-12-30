import { z } from "zod";
import { datetime, date, opt, range, ref, str, txt } from "../primitives";

/**
 * Payload schemas for COGNITO (Project Model Spec 5.3) and ORACLE (5.4, and Dataset from 5.10).
 * Baseline is left for later: it refers to a Metric, which ATLAS creates after Research.
 */

// --- 5.3 Knowledge (COGNITO) ---

export const Concept = z.strictObject({
  name: str(100),
  /** At the project's skill_level. */
  explanation: txt(2000),
  why_it_matters: str(400),
  difficulty: z.enum(["basic", "intermediate", "advanced"]),
});

export const Prerequisite = z
  .strictObject({
    skill: str(120),
    required_level: z.enum(["basic", "working", "advanced"]),
    team_has_it: z.enum(["yes", "partly", "no", "unknown"]),
    learning_effort: opt(range()),
    resources: z
      .array(z.strictObject({ title: str(200), url: opt(str(500)), excerpt_ref: opt(ref()) }))
      .max(10),
  })
  // E11: a resource with a URL must point at a stored SourceExcerpt (D3).
  .refine((p) => p.resources.every((r) => r.url === null || r.excerpt_ref !== null), {
    message: "a learning resource with a url needs an excerpt_ref to a stored SourceExcerpt (E11)",
    path: ["resources"],
  });

export const GlossaryTerm = z.strictObject({
  term: str(80),
  definition: str(500),
});

// --- 5.4 Evidence (ORACLE) ---

export const SOURCE_TYPES = [
  "peer_reviewed", "preprint", "official_docs", "open_source_repo", "package", "model_card",
  "dataset_card", "vendor_page", "blog", "forum", "other",
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

/** Spec 5.4: the credibility tier is derived from the source type, by CORE. */
export function credibilityTier(t: SourceType): 1 | 2 | 3 {
  if (t === "peer_reviewed" || t === "official_docs") return 1;
  if (t === "preprint" || t === "open_source_repo" || t === "package" || t === "model_card" || t === "dataset_card") return 2;
  return 3;
}

export const Source = z
  .strictObject({
    source_type: z.enum(SOURCE_TYPES),
    title: str(400),
    authors: z.array(str(120)).max(50),
    year: opt(z.number().int().min(1800).max(2100)),
    venue: opt(str(200)),
    url: str(500),
    doi: opt(str(100)),
    arxiv_id: opt(str(40)),
    retrieved_at: datetime(),
    resolution: z.enum(["resolved", "not_applicable"]),
    /** Derived by CORE from source_type (null in a proposal; CORE fills it). */
    credibility_tier: opt(z.union([z.literal(1), z.literal(2), z.literal(3)])),
    signals: z.strictObject({
      citations: opt(z.number().int().min(0)),
      stars: opt(z.number().int().min(0)),
      last_activity: opt(date()),
      license: opt(str(80)),
      downloads: opt(z.number().int().min(0)),
    }),
  })
  // D11: scholarly sources must be resolved to a real DOI or arXiv record.
  .refine((s) => !(s.source_type === "peer_reviewed" || s.source_type === "preprint") || s.resolution === "resolved", {
    message: "a peer_reviewed or preprint source must be resolved (D11)",
    path: ["resolution"],
  });

export const SourceExcerpt = z.strictObject({
  source: ref(),
  /** Verbatim text from the fetched source. */
  quote: txt(1200),
  location: opt(str(120)),
});

export const ResearchCoverage = z.strictObject({
  category: z.enum(["academic", "open_source", "commercial"]),
  queries: z.array(str(200)).max(20),
  result_count: z.number().int().min(0),
  searched_at: datetime(),
  no_evidence_found: z.boolean(),
  status: z.enum(["complete", "partial", "failed"]),
  failure_note: opt(str(300)),
});

export const ExistingSolution = z.strictObject({
  name: str(120),
  kind: z.enum(["academic", "open_source", "commercial"]),
  description: txt(1000),
  strengths: z.array(str(200)).max(8),
  weaknesses: z.array(str(200)).max(8),
  overlap: z.enum(["none", "partial", "high"]),
  url: opt(str(500)),
});

export const Approach = z.strictObject({
  name: str(120),
  description: txt(1000),
  typical_use: str(300),
  pros: z.array(str(200)).max(8),
  cons: z.array(str(200)).max(8),
});

export const Limitation = z.strictObject({
  statement: str(400),
  applies_to: ref(),
});

// --- 5.10 ML pack ---

export const Dataset = z.strictObject({
  name: str(120),
  access: z.enum(["public", "on_request", "private", "to_be_collected"]),
  modality: z.enum(["tabular", "text", "image", "audio", "video", "time_series", "graph", "multimodal"]),
  size: opt(str(120)),
  license: opt(str(80)),
  labeling_needed: z.boolean(),
  labeling_effort: opt(range()),
  bias_notes: opt(str(600)),
  source: opt(ref()),
});
