import type { ModelConfig, Tier, TierConfig } from "./types";

/**
 * Initial tier configuration (D29). The final model per tier is chosen by benchmark (open item A3).
 * Prices are Groq's listed prices as recorded on 2026-12-28 (plan Section 15); strict mode is
 * available on both models (checked against Groq's documentation and a live probe, 2026-12-29).
 */
export const GPT_OSS_120B: ModelConfig = { id: "openai/gpt-oss-120b", strict: true, priceIn: 0.33, priceOut: 0.71 };
export const GPT_OSS_20B: ModelConfig = { id: "openai/gpt-oss-20b", strict: true, priceIn: 0.17, priceOut: 0.36 };

export const DEFAULT_TIERS: Record<Tier, TierConfig> = {
  R: { primary: GPT_OSS_120B, fallback: GPT_OSS_20B },
  F: { primary: GPT_OSS_20B, fallback: GPT_OSS_120B },
  G: { primary: GPT_OSS_20B, fallback: null },
};
