import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { assistantFeatures } from "../../src/server/ai/config";
import { crmTools } from "../../src/server/ai/crm-tools";
import { fakeModel, fakeModelCapabilities } from "../../src/server/ai/fake-model";
import { runModel, type ModelAdapter, type ModelCapabilities, type ModelConfiguration, type ModelRequest } from "../../src/server/ai/runtime";

vi.mock("server-only", () => ({}));

const request = {
  messages: [{ role: "user", parts: [{ kind: "text", text: "Synthetic private message" }] }],
} as const satisfies ModelRequest;
const model = (provider: string, adapter: ModelAdapter = fakeModel()) => ({
  provider, model: "synthetic", transport: "fake" as const, capabilities: fakeModelCapabilities as ModelCapabilities, adapter,
});
const config = (...entries: ReturnType<typeof model>[]): ModelConfiguration => ({
  models: new Map(entries.map(entry => [entry.provider, entry])),
  defaultModel: entries[0].provider,
  timeoutMs: 1000,
  maxOutputTokens: 100,
});
const run = (configuration: ModelConfiguration, input: ModelRequest = request) =>
  Array.fromAsync(runModel(configuration, input));
const error = (code: string, sequence = 0) => ({ type: "error", code, sequence });

beforeEach(() => {
  vi.stubEnv("HARVEST_ASSISTANT", "enabled");
  vi.stubEnv("HARVEST_AI_LIVE_MODELS", undefined);
  vi.stubEnv("HARVEST_AI_TOOL_EXECUTION", undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Harvest model runtime", () => {
  it("uses credential-free fakes and selects another provider through a configured profile", async () => {
    const transport = vi.spyOn(globalThis, "fetch");
    const network = transport.mockRejectedValue(new Error("Unexpected network access"));
    const primary = model("primary");
    const secondary = model("secondary", fakeModel([{ type: "text", text: "Other synthetic response" }]));
    const configuration = { ...config(primary, secondary), profiles: new Map([["reasoning", "secondary"]]) };
    expect(await run(configuration)).toMatchObject([
      { type: "text", text: "Synthetic response", sequence: 0 },
      { type: "finish", provider: "primary", sequence: 1 },
    ]);
    expect(await run(configuration, { ...request, profile: "reasoning" })).toMatchObject([
      { type: "text", text: "Other synthetic response", sequence: 0 },
      { type: "finish", provider: "secondary", sequence: 1 },
    ]);
    expect(await run(configuration, { ...request, profile: "missing" })).toEqual([error("model_unavailable")]);
    expect(network).not.toHaveBeenCalled();
  });

  it("orders text chunks, then emits one terminal event with normalized token usage", async () => {
    const adapter = fakeModel([
      { type: "text", text: "first" }, { type: "text", text: "second" },
      { type: "finish", usage: { inputTokens: 4, outputTokens: 2 } },
    ]);
    expect(await run(config(model("primary", adapter)), { ...request, streaming: true })).toEqual([
      { type: "text", text: "first", sequence: 0 },
      { type: "text", text: "second", sequence: 1 },
      { type: "finish", provider: "primary", model: "synthetic", sequence: 2, usage: { inputTokens: 4, outputTokens: 2 } },
    ]);
  });

  it("validates structured JSON and withholds it until the provider finishes", async () => {
    const input = { ...request, output: z.strictObject({ result: z.number() }) };
    const structured = { type: "structured", value: { result: 3 } } as const;
    expect(await run(config(model("primary", fakeModel([structured]))), input)).toMatchObject([
      { type: "structured", value: { result: 3 }, sequence: 0 }, { type: "finish", sequence: 1 },
    ]);
    expect(await run(config(model("primary", fakeModel([structured, { type: "fail" }]))), input))
      .toEqual([error("provider_error")]);
    const invalid = fakeModel([{ type: "structured", value: { result: 3, unexpected: true } }]);
    expect(await run(config(model("primary", invalid)), input)).toEqual([error("invalid_model_output")]);
    const reservedKey = fakeModel([{ type: "structured", value: JSON.parse('{"result":3,"__proto__":true}') }]);
    expect(await run(config(model("primary", reservedKey)), input)).toEqual([error("invalid_model_output")]);
  });

  it("accepts only validated proposals and passes no tool, actor or approval callback to the adapter", async () => {
    const submit = vi.fn();
    const approve = vi.fn();
    const proposal = { type: "tool-proposal", name: "crm_create_task", args: { title: "Synthetic task" } } as const;
    const fake = fakeModel([proposal]);
    const generate = vi.fn(fake.generate);
    const input = {
      ...request,
      proposals: [{ name: proposal.name, description: "Propose a CRM task",
        input: crmTools.crm_create_task.input, execute: submit, approve }],
    };
    vi.stubEnv("HARVEST_AI_TOOL_EXECUTION", "enabled");
    expect(await run(config(model("primary", { generate })), input)).toMatchObject([
      { ...proposal, sequence: 0, args: { title: "Synthetic task", priority: "none", dueAt: null } },
      { type: "finish", sequence: 1 },
    ]);
    expect(Object.keys(generate.mock.calls[0][0]).sort())
      .toEqual(["maxOutputTokens", "messages", "model", "outputSchema", "signal", "streaming", "tools"]);
    expect(Object.keys(generate.mock.calls[0][0].tools[0]).sort()).toEqual(["description", "inputSchema", "name"]);
    expect(submit).not.toHaveBeenCalled();
    expect(approve).not.toHaveBeenCalled();
    expect(await run(config(model("primary", fakeModel([{ ...proposal, name: "decideToolApproval" }]))), input))
      .toEqual([error("unknown_tool")]);
    expect(await run(config(model("primary", fake)), request)).toEqual([error("unknown_tool")]);
    expect(await run(config(model("primary", fakeModel([{ ...proposal, args: { ...proposal.args, approvalId: "x" } }]))), input))
      .toEqual([error("invalid_model_output")]);
  });

  it("times out even when a transport is stuck, and cancels a fake mid-generation", async () => {
    vi.useFakeTimers();
    const stop = vi.fn(() => new Promise<IteratorResult<never>>(() => {}));
    const stuck = { generate: () => ({ [Symbol.asyncIterator]: () => ({ next: stop, return: stop }) }) };
    const timed = run({ ...config(model("primary", stuck)), timeoutMs: 20 });
    await vi.advanceTimersByTimeAsync(20);
    expect(await timed).toEqual([error("timeout")]);
    expect(stop).toHaveBeenCalledTimes(2);

    const caller = new AbortController();
    const adapter = fakeModel([
      { type: "text", text: "first" }, { type: "wait", ms: 500 }, { type: "text", text: "unreachable" },
    ]);
    const result = runModel(config(model("primary", adapter)), { ...request, streaming: true, signal: caller.signal });
    expect((await result.next()).value).toEqual({ type: "text", text: "first", sequence: 0 });
    const pending = result.next();
    await vi.advanceTimersByTimeAsync(1);
    caller.abort("Private cancellation reason");
    expect((await pending).value).toEqual(error("cancelled", 1));
    expect((await result.next()).done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("closes a pending read immediately when the caller closes the iterator", async () => {
    vi.useFakeTimers();
    const next = vi.fn(() => new Promise<IteratorResult<never>>(() => {}));
    const generate = vi.fn(() => ({ [Symbol.asyncIterator]: () => ({ next }) }));
    const result = runModel(config(model("primary", { generate })), request);
    const pending = result.next();
    await Promise.resolve();
    expect(next).toHaveBeenCalledOnce();
    await expect(result.return?.()).resolves.toMatchObject({ done: true });
    await expect(pending).resolves.toMatchObject({ done: true });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("handles cancellation and a synchronous adapter failure from the same read", async () => {
    const caller = new AbortController();
    const adapter = { generate: () => ({ [Symbol.asyncIterator]: () => ({ next() {
      caller.abort();
      throw new Error("Synthetic transport failure");
    } }) }) };
    expect(await run(config(model("primary", adapter)), { ...request, signal: caller.signal })).toEqual([error("cancelled")]);
  });

  it("disarms the deadline once a complete structured result reaches the consumer", async () => {
    vi.useFakeTimers();
    const adapter = fakeModel([{ type: "structured", value: { result: 3 } }]);
    const result = runModel(config(model("primary", adapter)), { ...request, output: z.strictObject({ result: z.number() }) });
    expect((await result.next()).value).toMatchObject({ type: "structured" });
    await vi.advanceTimersByTimeAsync(2000);
    expect((await result.next()).value).toMatchObject({ type: "finish" });
    expect((await result.next()).done).toBe(true);
  });

  it("rejects incompatible capabilities and only falls back before emitting plain text", async () => {
    const adapter = model("primary");
    const textOnly = { ...adapter, capabilities: { ...adapter.capabilities, streaming: false, structuredOutput: false } };
    expect(await run(config(textOnly), { ...request, output: z.string() })).toEqual([error("unsupported_capability")]);
    expect(await run(config(textOnly), { messages: [{ role: "user", parts: [{ kind: "image", mediaType: "image/png", bytes: new Uint8Array() }] }] }))
      .toEqual([error("unsupported_capability")]);

    const secondary = model("secondary");
    const fallback = (primary: typeof adapter) => ({ ...config(primary, secondary), fallbackModel: "secondary" });
    expect(await run(fallback(textOnly), { ...request, streaming: true })).toMatchObject([
      { type: "text", sequence: 0 }, { type: "finish", provider: "secondary", sequence: 1 },
    ]);
    expect(await run(fallback(model("primary", fakeModel([{ type: "fail" }]))))).toMatchObject([
      { type: "text", sequence: 0 }, { type: "finish", provider: "secondary", sequence: 1 },
    ]);
    const afterText = model("primary", fakeModel([{ type: "text", text: "committed" }, { type: "fail" }]));
    expect(await run(fallback(afterText))).toEqual([{ type: "text", text: "committed", sequence: 0 }, error("provider_error", 1)]);
    // Media stays with the selected provider even when the fallback declares the modality.
    const media = { messages: [{ role: "user", parts: [{ kind: "image", mediaType: "image/png", bytes: new Uint8Array([1]) }] }] } as const satisfies ModelRequest;
    const imageCapable = (entry: typeof adapter) => ({ ...entry, capabilities: { ...entry.capabilities, inputModalities: ["text", "image"] as const } });
    const mediaSecondary = vi.fn(fakeModel().generate);
    const mediaFallback = { ...config(imageCapable(model("primary", fakeModel([{ type: "fail" }]))), imageCapable(model("secondary", { generate: mediaSecondary }))), fallbackModel: "secondary" };
    expect(await run(mediaFallback, media)).toEqual([error("provider_error")]);
    expect(await run({ ...mediaFallback, models: new Map([...mediaFallback.models].map(([name, entry]) => [name, name === "primary" ? { ...entry, capabilities: fakeModelCapabilities as ModelCapabilities } : entry])) }, media))
      .toEqual([error("unsupported_capability")]);
    expect(mediaSecondary).not.toHaveBeenCalled();
  });

  it("fails closed by default and cannot dispatch to live transport", async () => {
    expect(assistantFeatures({})).toEqual({ assistant: false, liveModels: false, toolExecution: false });
    expect(assistantFeatures({ HARVEST_AI_LIVE_MODELS: "enabled", HARVEST_AI_TOOL_EXECUTION: "enabled" }))
      .toEqual(assistantFeatures({}));
    const generate = vi.fn(fakeModel().generate);
    vi.stubEnv("HARVEST_ASSISTANT", undefined);
    expect(await run(config(model("primary", { generate })))).toEqual([error("assistant_disabled")]);
    vi.stubEnv("HARVEST_ASSISTANT", "enabled");
    const liveConfig = { ...config(model("primary")), models: new Map([
      ["primary", { ...model("primary", { generate }), transport: "live" as const }],
    ]) };
    expect(await run(liveConfig)).toEqual([error("live_models_disabled")]);
    vi.stubEnv("HARVEST_AI_LIVE_MODELS", "enabled");
    expect(await run(liveConfig)).toEqual([error("model_unavailable")]);
    expect(generate).not.toHaveBeenCalled();
  });

  it("keeps provider errors, credentials and private content out of logs and failure events", async () => {
    const logs = (["error", "warn", "info", "log", "debug"] as const).map(method => vi.spyOn(console, method));
    const adapter = { generate: () => { throw new Error("Synthetic credential and private content"); } };
    expect(await run(config(model("primary", adapter)))).toEqual([error("provider_error")]);
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });
});
