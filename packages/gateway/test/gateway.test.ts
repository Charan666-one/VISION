import { describe, expect, it } from "vitest";
import { DEFAULT_TIERS, GatewayError, ModelGateway, durationMs, type LedgerEntry, type Meter, type ModelCall, type Transport } from "../src";

type Reply = { status: number; body: unknown; headers?: Record<string, string> };

function fake(replies: Reply[]) {
  const sent: { model: string; strict: boolean }[] = [];
  const transport: Transport = async (_url, init) => {
    const body = JSON.parse(init.body);
    sent.push({ model: body.model, strict: body.response_format.json_schema.strict });
    const r = replies.shift() ?? { status: 500, body: {} };
    const h = Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    return { status: r.status, headers: { get: (n: string) => h[n.toLowerCase()] ?? null }, text: async () => JSON.stringify(r.body) };
  };
  return { transport, sent };
}

function memoryMeter(spent = 0) {
  const entries: LedgerEntry[] = [];
  const meter: Meter = { record: async (e) => void entries.push(e), spentUsd: async () => spent + entries.reduce((s, e) => s + e.costUsd, 0) };
  return { meter, entries };
}

const ok = (content: unknown, usage = { prompt_tokens: 1000, completion_tokens: 500 }): Reply => ({
  status: 200,
  body: { choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }], usage },
});

const call: ModelCall = {
  tier: "R", system: "You are GENESIS.", user: "Classify this idea.", schemaName: "classify",
  schema: { type: "object", properties: { a: { type: "string" } }, required: ["a"], additionalProperties: false },
  maxOutputTokens: 1000, meta: { projectId: "p", engine: "GENESIS", task: "classify", jobId: null, promptVersion: "genesis.classify@1" },
};

function gateway(replies: Reply[], extra: { spent?: number; budget?: number } = {}) {
  const f = fake(replies);
  const m = memoryMeter(extra.spent);
  const sleeps: number[] = [];
  const gw = new ModelGateway({
    tiers: DEFAULT_TIERS, meter: m.meter, budgetUsd: extra.budget ?? 1, transport: f.transport,
    sleep: async (ms) => void sleeps.push(ms),
  });
  return { gw, ...f, ...m, sleeps };
}

describe("Model Gateway", () => {
  it("routes the tier to its model in strict mode, parses the output and meters the call", async () => {
    const g = gateway([ok({ a: "web_app" })]);
    const r = await g.gw.call(call);
    expect(r).toMatchObject({ data: { a: "web_app" }, modelId: "openai/gpt-oss-120b", inputTokens: 1000, outputTokens: 500, attempts: 1 });
    expect(r.costUsd).toBeCloseTo((1000 * 0.33 + 500 * 0.71) / 1e6);
    expect(g.sent).toEqual([{ model: "openai/gpt-oss-120b", strict: true }]);
    expect(g.entries).toHaveLength(1);
    expect(g.entries[0]).toMatchObject({ engine: "GENESIS", outcome: "ok", promptVersion: "genesis.classify@1" });
  });

  it("waits out a rate limit and tries again", async () => {
    const g = gateway([{ status: 429, body: { error: { message: "Rate limit reached. Please try again in 6.5s." } } }, ok({ a: "x" })]);
    const r = await g.gw.call(call);
    expect(r.attempts).toBe(2);
    expect(g.sleeps).toEqual([6500]);
  });

  it("falls back to the tier's second model after 3 failed attempts", async () => {
    const g = gateway([{ status: 503, body: {} }, { status: 503, body: {} }, { status: 503, body: {} }, ok({ a: "x" })]);
    const r = await g.gw.call(call);
    expect(r.modelId).toBe("openai/gpt-oss-20b");
    expect(g.sent.map((s) => s.model)).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-120b", "openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  });

  it("moves to the fallback at once when a model's daily allowance is used up (D32)", async () => {
    const g = gateway([{ status: 429, body: { error: { message: "Rate limit reached for model `m` on tokens per day (TPD): Limit 200000, Used 199230, Requested 2815. Please try again in 14m43.44s." } } }, ok({ a: "x" })]);
    const r = await g.gw.call(call);
    expect(r.modelId).toBe("openai/gpt-oss-20b");
    expect(g.sleeps).toEqual([]);
  });

  it("skips a model that is out for the day until its allowance frees up (D33)", async () => {
    const g = gateway([{ status: 429, body: { error: { message: "Rate limit reached for model `m` on tokens per day (TPD): Limit 200000, Used 199230, Requested 2815. Please try again in 14m43.44s." } } }, ok({ a: "x" }), ok({ a: "y" })]);
    await g.gw.call(call);
    const r = await g.gw.call(call);
    expect(r.modelId).toBe("openai/gpt-oss-20b");
    expect(g.sent.map((s) => s.model)).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b", "openai/gpt-oss-20b"]);
  });

  it("stops with daily_limit when every model of the tier is out for the day", async () => {
    const g = gateway([{ status: 429, body: { error: { message: "Rate limit reached for model `m` on tokens per day (TPD): Limit 200000, Used 199230, Requested 2815. Please try again in 14m43.44s." } } }, { status: 429, body: { error: { message: "Rate limit reached for model `m` on tokens per day (TPD): Limit 200000, Used 199230, Requested 2815. Please try again in 14m43.44s." } } }]);
    await expect(g.gw.call(call)).rejects.toMatchObject({ kind: "daily_limit", message: expect.stringMatching(/daily allowance.*15 minutes/) });
    expect(g.sleeps).toEqual([]);
    expect(g.sent).toHaveLength(2);
  });

  it("fails visibly when every attempt fails", async () => {
    const g = gateway([]);
    await expect(g.gw.call(call)).rejects.toMatchObject({ kind: "unavailable" });
    expect(g.entries.every((e) => e.outcome === "error")).toBe(true);
  });

  it("stops before a call that could cross the budget (D18)", async () => {
    const g = gateway([ok({ a: "x" })], { spent: 0.9995, budget: 1 });
    await expect(g.gw.call(call)).rejects.toMatchObject({ kind: "budget_exceeded" });
    expect(g.sent).toHaveLength(0);
  });

  it("paces calls to the account's per-minute token window, and refuses calls that can never fit", async () => {
    const limited = { "x-ratelimit-limit-tokens": "8000", "x-ratelimit-remaining-tokens": "100", "x-ratelimit-reset-tokens": "12s" };
    const g = gateway([{ ...ok({ a: "1" }), headers: limited }, ok({ a: "2" })]);
    await g.gw.call(call);
    await g.gw.call(call);
    expect(g.sleeps[0]).toBeGreaterThan(11_000);
    await expect(g.gw.call({ ...call, maxOutputTokens: 9000 })).rejects.toMatchObject({ kind: "too_large" });
  });

  it("treats a cut-off answer and a refused request as fatal for this call", async () => {
    const cut = gateway([{ status: 200, body: { choices: [{ message: { content: "{\"a\":" }, finish_reason: "length" }], usage: {} } }]);
    await expect(cut.gw.call(call)).rejects.toBeInstanceOf(GatewayError);
    const refused = gateway([{ status: 400, body: { error: { message: "invalid schema" } } }]);
    await expect(refused.gw.call(call)).rejects.toMatchObject({ kind: "rejected" });
    expect(refused.sent).toHaveLength(1);
  });

  it("parses provider durations", () => {
    expect(durationMs("697ms")).toBe(697);
    expect(durationMs("14m24s")).toBe(864_000);
    expect(durationMs("1m30.5s")).toBe(90_500);
  });

  it("treats Groq's post-generation schema refusal as an invalid answer, with the field that broke", async () => {
    const msg = "Generated JSON does not match the expected schema. Please adjust your prompt. See 'failed_generation' for more details. Error: jsonschema: '/a' does not validate with /properties/a/maxLength: maxLength: got 358, want 300";
    const { gw, sent } = gateway([{ status: 400, body: { error: { message: msg, type: "invalid_request_error", code: "json_validate_failed" } } }]);
    await expect(gw.call(call)).rejects.toMatchObject({ kind: "invalid_output", message: expect.stringContaining("maxLength: got 358, want 300") });
    expect(sent).toHaveLength(1);
  });
});
