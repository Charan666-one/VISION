import { GatewayError, type Meter, type ModelCall, type ModelConfig, type ModelResult, type Tier, type TierConfig, type Transport } from "./types";

/**
 * The Model Gateway (Architecture 5.1): tier routing, strict structured output where the model
 * supports it, retries and the tier's fallback model, per-model rate pacing, metering and the
 * budget guard. One adapter today: Groq's OpenAI-compatible chat completions API (D10).
 */

export interface GatewayOptions {
  tiers: Record<Tier, TierConfig>;
  meter: Meter;
  /** Ceiling per project in USD (D18: $1.00 per full blueprint; a configuration value in v1). */
  budgetUsd: number;
  transport?: Transport;
  baseUrl?: string;
  apiKey?: string;
  /** Attempts per model before moving to the fallback (Engine Contracts 1.5: 3 per call). */
  attemptsPerModel?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

interface Pace {
  limitTokens: number | null;
  remainingTokens: number | null;
  resetAt: number;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class ModelGateway {
  private pace = new Map<string, Pace>();
  /** Models whose daily allowance is used up, until when (D33): skipped instead of asked again. */
  private outUntil = new Map<string, { until: number; message: string }>();
  private readonly transport: Transport;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  constructor(private readonly opts: GatewayOptions) {
    this.transport = opts.transport ?? (fetch as unknown as Transport);
    this.sleep = opts.sleep ?? defaultSleep;
    this.now = opts.now ?? Date.now;
  }

  async call(c: ModelCall): Promise<ModelResult> {
    const tier = this.opts.tiers[c.tier];
    const estimate = estimateTokens(c);
    // Budget guard (D18): stop before a call that could cross the ceiling.
    const spent = await this.opts.meter.spentUsd(c.meta.projectId);
    const worst = cost(tier.primary, estimate.input, c.maxOutputTokens);
    if (spent + worst > this.opts.budgetUsd) {
      throw new GatewayError("budget_exceeded", `this call could cost $${worst.toFixed(4)}; $${spent.toFixed(4)} of the $${this.opts.budgetUsd.toFixed(2)} budget is already spent`);
    }
    const models = [tier.primary, ...(tier.fallback ? [tier.fallback] : [])];
    let lastError = "no attempt made";
    let attempts = 0;
    const daily: string[] = [];
    for (const model of models) {
      const out = this.outUntil.get(model.id);
      if (out && out.until > this.now()) {
        daily.push(out.message.replace(/about .*$/, `about ${humanMinutes(out.until - this.now())}`));
        continue;
      }
      for (let a = 0; a < (this.opts.attemptsPerModel ?? 3); a++) {
        attempts++;
        const r = await this.attempt(c, model, estimate.total);
        if (r.ok) return { ...r.result, attempts };
        lastError = r.error;
        // A daily allowance is not worth waiting for inside a task: try the fallback at once (D32).
        if (r.fatal === "daily_limit") {
          daily.push(r.error);
          break;
        }
        if (r.fatal) throw new GatewayError(r.fatal, r.error);
        if (r.waitMs) {
          c.onWait?.(r.waitMs);
          await this.sleep(r.waitMs);
        }
      }
    }
    if (daily.length === models.length) throw new GatewayError("daily_limit", daily.join("; "));
    throw new GatewayError("unavailable", `the model service is unavailable: ${lastError}`);
  }

  private async attempt(
    c: ModelCall,
    model: ModelConfig,
    estimatedTotal: number,
  ): Promise<{ ok: true; result: Omit<ModelResult, "attempts"> } | { ok: false; error: string; waitMs?: number; fatal?: GatewayError["kind"] }> {
    const p = this.pace.get(model.id);
    if (p?.limitTokens && estimatedTotal > p.limitTokens) {
      return { ok: false, fatal: "too_large", error: `about ${estimatedTotal} tokens, but ${model.id} allows ${p.limitTokens} per minute on this account` };
    }
    // Wait for the provider's per-minute token window instead of failing (free-plan accounts).
    if (p && p.remainingTokens !== null && p.remainingTokens < estimatedTotal && p.resetAt > this.now()) {
      const wait = p.resetAt - this.now() + 50;
      c.onWait?.(wait);
      await this.sleep(wait);
    }
    const started = this.now();
    const body = {
      model: model.id,
      messages: [
        { role: "system", content: c.system },
        { role: "user", content: c.user },
      ],
      response_format: { type: "json_schema", json_schema: { name: c.schemaName, strict: model.strict, schema: c.schema } },
      max_completion_tokens: c.maxOutputTokens,
      reasoning_effort: c.reasoningEffort ?? "medium",
      include_reasoning: false,
      temperature: 0.3,
    };
    let res: Awaited<ReturnType<Transport>>;
    try {
      res = await this.transport(`${this.opts.baseUrl ?? "https://api.groq.com/openai/v1"}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.opts.apiKey ?? process.env.GROQ_API_KEY ?? "proxy-injected"}` },
        body: JSON.stringify(body),
        signal: c.signal,
      });
    } catch (err) {
      if (c.signal?.aborted) throw err;
      return this.failed(c, model, started, `network: ${(err as Error).message}`, 1000);
    }
    this.updatePace(model.id, res.headers);
    const text = await res.text();
    if (res.status === 429) {
      const wait = retryAfterMs(res.headers, text) ?? 5000;
      // Groq names the window in the message: "tokens per day (TPD)" or "requests per day (RPD)".
      if (/per day|\((?:TPD|RPD)\)/i.test(text)) {
        this.outUntil.set(model.id, { until: this.now() + wait, message: `${model.id} has used its daily allowance on this account; it frees up in about ${humanMinutes(wait)}` });
        return this.failed(c, model, started, `${model.id} has used its daily allowance on this account; it frees up in about ${humanMinutes(wait)}`, 0, "daily_limit");
      }
      return this.failed(c, model, started, "rate limited", wait);
    }
    if (res.status >= 500) return this.failed(c, model, started, `provider error ${res.status}`, 2000);
    if (res.status >= 400) {
      const msg = errorMessage(text);
      // A schema the model could not satisfy in best-effort mode is an output problem, not a defect.
      // Groq validates strict output after generation: an answer that broke a limit (such as maxLength)
      // comes back as a 400 with code json_validate_failed. The caller repairs it (Engine Contracts 1.5).
      if (/json_validate_failed|failed to generate json|does not match the expected schema/i.test(`${msg} ${text}`)) {
        return this.failed(c, model, started, schemaErrorDetail(msg), 0, "invalid_output");
      }
      return this.failed(c, model, started, `request refused (${res.status}): ${msg}`, 0, "rejected");
    }
    let json: { choices?: { message?: { content?: string }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    try {
      json = JSON.parse(text);
    } catch {
      return this.failed(c, model, started, "unreadable provider response", 1000);
    }
    const choice = json.choices?.[0];
    const inputTokens = json.usage?.prompt_tokens ?? 0;
    const outputTokens = json.usage?.completion_tokens ?? 0;
    const latencyMs = this.now() - started;
    const costUsd = cost(model, inputTokens, outputTokens);
    if (choice?.finish_reason === "length") {
      await this.record(c, model, inputTokens, outputTokens, latencyMs, "error", "output limit reached");
      return { ok: false, fatal: "invalid_output", error: `the answer was cut off at ${c.maxOutputTokens} output tokens` };
    }
    let data: unknown;
    try {
      data = JSON.parse(choice?.message?.content ?? "");
    } catch {
      await this.record(c, model, inputTokens, outputTokens, latencyMs, "error", "invalid JSON");
      return { ok: false, fatal: "invalid_output", error: "the model's output was not valid JSON" };
    }
    await this.record(c, model, inputTokens, outputTokens, latencyMs, "ok", null);
    return { ok: true, result: { data, modelId: model.id, inputTokens, outputTokens, costUsd, latencyMs } };
  }

  private async failed(c: ModelCall, model: ModelConfig, started: number, error: string, waitMs: number, fatal?: GatewayError["kind"]) {
    await this.record(c, model, 0, 0, this.now() - started, "error", error);
    return { ok: false as const, error, waitMs, fatal };
  }

  private record(c: ModelCall, model: ModelConfig, inputTokens: number, outputTokens: number, latencyMs: number, outcome: "ok" | "error", error: string | null) {
    return this.opts.meter.record({
      ...c.meta, modelId: model.id, tier: c.tier, inputTokens, outputTokens, costUsd: cost(model, inputTokens, outputTokens), latencyMs, outcome, error,
    });
  }

  private updatePace(modelId: string, h: { get(n: string): string | null }) {
    const limit = num(h.get("x-ratelimit-limit-tokens"));
    const remaining = num(h.get("x-ratelimit-remaining-tokens"));
    const reset = durationMs(h.get("x-ratelimit-reset-tokens"));
    if (limit === null && remaining === null) return;
    this.pace.set(modelId, { limitTokens: limit, remainingTokens: remaining, resetAt: this.now() + (reset ?? 60_000) });
  }
}

export function cost(m: ModelConfig, inputTokens: number, outputTokens: number): number {
  return (inputTokens * m.priceIn + outputTokens * m.priceOut) / 1_000_000;
}

/** Rough size of a call: about 4 characters per token for the prompt and schema, plus the output allowance. */
export function estimateTokens(c: Pick<ModelCall, "system" | "user" | "schema" | "maxOutputTokens">) {
  const input = Math.ceil((c.system.length + c.user.length + JSON.stringify(c.schema).length) / 4);
  return { input, total: input + c.maxOutputTokens };
}

function num(v: string | null): number | null {
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Parses provider durations such as "697ms", "6s", "1m30.5s", "14m24s". */
export function durationMs(v: string | null): number | null {
  if (!v) return null;
  let total = 0;
  let matched = false;
  for (const m of v.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)) {
    matched = true;
    const n = Number(m[1]);
    total += m[2] === "ms" ? n : m[2] === "s" ? n * 1000 : m[2] === "m" ? n * 60_000 : n * 3_600_000;
  }
  return matched ? Math.ceil(total) : null;
}

function humanMinutes(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60000));
  return m >= 90 ? `${Math.round(m / 60)} hours` : `${m} minute${m === 1 ? "" : "s"}`;
}

function retryAfterMs(h: { get(n: string): string | null }, body: string): number | null {
  const ra = h.get("retry-after");
  if (ra && Number.isFinite(Number(ra))) return Number(ra) * 1000;
  const m = /try again in ([\dhms.]+)/i.exec(body);
  return m ? durationMs(m[1]!) : null;
}

function errorMessage(text: string): string {
  try {
    const j = JSON.parse(text);
    return String(j.error?.message ?? text).slice(0, 300);
  } catch {
    return text.slice(0, 300);
  }
}

/** The useful part of a schema-validation error: which field broke which limit. */
export function schemaErrorDetail(msg: string): string {
  const m = /Error: (jsonschema: .*)$/s.exec(msg);
  return m ? m[1]!.slice(0, 400) : msg.slice(0, 400);
}
