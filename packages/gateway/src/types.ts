/** Model Gateway types (Architecture 5.1, D10). Engines name a tier, never a model. */

export type Tier = "R" | "F" | "G";

export interface ModelConfig {
  id: string;
  /** Strict JSON-schema mode (constrained decoding) is available for this model. */
  strict: boolean;
  /** USD per million tokens. */
  priceIn: number;
  priceOut: number;
}

export interface TierConfig {
  primary: ModelConfig;
  fallback: ModelConfig | null;
}

export interface CallMeta {
  projectId: string;
  engine: string;
  task: string;
  jobId: string | null;
  promptVersion: string;
}

export interface ModelCall {
  tier: Tier;
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  reasoningEffort?: "low" | "medium" | "high";
  meta: CallMeta;
  signal?: AbortSignal;
  /** Told before the gateway waits for the provider (rate window or retry delay), with the wait in ms. */
  onWait?: (ms: number) => void;
}

export interface ModelResult {
  data: unknown;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  attempts: number;
}

export interface LedgerEntry extends CallMeta {
  modelId: string;
  tier: Tier;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  outcome: "ok" | "error";
  error: string | null;
}

/** Where calls are metered (the cost ledger, D18). CORE provides the PostgreSQL one. */
export interface Meter {
  record(entry: LedgerEntry): Promise<void>;
  spentUsd(projectId: string): Promise<number>;
}

export type GatewayErrorKind =
  /** The budget guard stopped the call before it was made (D18). */
  | "budget_exceeded"
  /** Every attempt on the primary and fallback model failed (timeouts, outages, rate limits). */
  | "unavailable"
  /** Every model of the tier has used up its daily allowance on this account (D32). Retry later. */
  | "daily_limit"
  /** The request can never fit this account's per-minute token limit. */
  | "too_large"
  /** The provider refused the request (bad schema or parameters): a defect, not retried. */
  | "rejected"
  /** The output was not valid JSON (best-effort mode only): the engine may repair. */
  | "invalid_output";

export class GatewayError extends Error {
  constructor(
    readonly kind: GatewayErrorKind,
    message: string,
  ) {
    super(message);
  }
}

/** The HTTP layer, injectable so tests never call a real provider. */
export type Transport = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;
