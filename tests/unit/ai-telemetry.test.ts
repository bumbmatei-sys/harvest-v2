import { describe, expect, it, vi } from "vitest";
import { serializeAiTelemetryEvent, validateAiTelemetryEvent } from "@/lib/ai/telemetry";

const runRef = "00000000-0000-4000-8000-000000000001";
const attemptRef = "00000000-0000-4000-8000-000000000002";
const proposalRef = "00000000-0000-4000-8000-000000000003";
const common = { schemaVersion: 1, occurredAt: "2026-12-01T10:00:00.123Z" };
const attempt = { ...common, correlation: { runRef, attemptRef } };
const fallback = { ...common, correlation: { runRef } };
const proposal = { ...common, correlation: { runRef, proposalRef } };
const modelIdentity = { provider: "synthetic-provider", model: "synthetic-model" };
const usage = { ...attempt, type: "usage_recorded", inputTokens: 25, outputTokens: 0, estimatedMicroUsd: 7 };

describe("AI operational telemetry", () => {
  it.each([
    { ...attempt, type: "model_attempt_started" },
    { ...attempt, type: "model_attempt_completed", durationMs: 200 },
    { ...attempt, type: "model_attempt_failed", durationMs: 0, outcome: "timeout" },
    { ...fallback, type: "model_fallback_considered", outcome: "budget_denied" },
    { ...fallback, type: "model_fallback_selected" },
    usage,
    { ...proposal, type: "tool_proposal_received" },
    { ...proposal, type: "tool_operation_denied", outcome: "not_authorized" },
    { ...proposal, type: "approval_outcome_recorded", outcome: "rejected" },
  ])("validates the allow-listed shape for $type", (event) => {
    expect(validateAiTelemetryEvent(event)).toEqual(event);
    expect(JSON.parse(serializeAiTelemetryEvent(event)!)).toEqual(event);
  });

  it("records every attempt-ending runtime code", () => {
    for (const outcome of ["unknown_tool", "unsupported_capability", "invalid_configuration", "transport_error"]) {
      expect(validateAiTelemetryEvent({ ...attempt, type: "model_attempt_failed", durationMs: 1, outcome })).not.toBeNull();
    }
    expect(validateAiTelemetryEvent({ ...attempt, type: "model_attempt_failed", durationMs: 1, outcome: "provider said no" })).toBeNull();
  });

  it("only allows exact reviewed model/provider pairs on eligible events", () => {
    const event = { ...attempt, type: "model_attempt_started", modelIdentity };
    expect(serializeAiTelemetryEvent({ ...event, modelIdentity: undefined }))
      .toBe(serializeAiTelemetryEvent({ ...attempt, type: event.type }));
    expect(serializeAiTelemetryEvent({ ...proposal, type: "tool_proposal_received", modelIdentity: undefined }))
      .toBeNull();
    expect(validateAiTelemetryEvent(event)).toBeNull();
    expect(validateAiTelemetryEvent(event, [{ ...modelIdentity, model: "other-model" }])).toBeNull();
    expect(validateAiTelemetryEvent(event, [modelIdentity])).toEqual(event);
    expect(validateAiTelemetryEvent({ ...proposal, type: "tool_proposal_received", modelIdentity }, [modelIdentity]))
      .toBeNull();
    expect(validateAiTelemetryEvent({ ...event, modelIdentity: { ...modelIdentity, extra: "hidden" } }, [modelIdentity]))
      .toBeNull();
    for (const model of ["Synthetic-Model", "synthetic-provider/synthetic-model", "synthetic.model-v1:0"]) {
      const real = { ...modelIdentity, model };
      expect(validateAiTelemetryEvent({ ...event, modelIdentity: real }, [real])).toEqual({ ...event, modelIdentity: real });
    }
    const oversized = { ...modelIdentity, model: "x".repeat(129) };
    expect(validateAiTelemetryEvent({ ...event, modelIdentity: oversized }, [oversized])).toBeNull();
    const emailAlias = { ...modelIdentity, model: "fixture@example.invalid" };
    expect(validateAiTelemetryEvent({ ...event, modelIdentity: emailAlias }, [emailAlias])).toBeNull();
  });

  it("rejects unknown categories, versions and unexpected correlation references", () => {
    expect(validateAiTelemetryEvent({ ...attempt, type: "other" })).toBeNull();
    expect(validateAiTelemetryEvent({ ...usage, schemaVersion: 2 })).toBeNull();
    expect(validateAiTelemetryEvent({ ...usage, correlation: { runRef } })).toBeNull();
    expect(validateAiTelemetryEvent({ ...usage, correlation: { runRef, attemptRef, personId: proposalRef } })).toBeNull();
    expect(validateAiTelemetryEvent({ ...usage, correlation: { runRef: "x".repeat(5_000), attemptRef } })).toBeNull();
    expect(validateAiTelemetryEvent({ ...usage, correlation: { runRef: "00000000-0000-0000-0000-000000000000", attemptRef } }))
      .toBeNull();
    expect(validateAiTelemetryEvent({ ...proposal, type: "approval_outcome_recorded", outcome: "not_authorized" })).toBeNull();
  });

  it("rejects malformed or oversized durations, counters and timestamps", () => {
    for (const bad of [-1, 0.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "1", null, undefined]) {
      expect(validateAiTelemetryEvent({ ...usage, inputTokens: bad })).toBeNull();
      expect(validateAiTelemetryEvent({ ...usage, outputTokens: bad })).toBeNull();
      expect(validateAiTelemetryEvent({ ...usage, estimatedMicroUsd: bad })).toBeNull();
      expect(validateAiTelemetryEvent({ ...attempt, type: "model_attempt_completed", durationMs: bad })).toBeNull();
    }
    for (const occurredAt of ["2026-02-29T10:00:00.123Z", "2026-12-01T10:00:00Z", "x".repeat(5_000)]) {
      expect(validateAiTelemetryEvent({ ...usage, occurredAt })).toBeNull();
    }
  });

  it("rejects unsafe properties without outputting values or diagnostics", () => {
    const consoleMethods = ["log", "info", "warn", "error"] as const;
    const spies = consoleMethods.map((method) => vi.spyOn(console, method).mockImplementation(() => {}));
    try {
      const fixtureAddress = "planted@example.invalid";
      const fakeSecret = "synthetic-secret-marker";
      const fields = {
        metadata: { arbitrary: "synthetic metadata" }, text: "private synthetic text", message: fixtureAddress,
        prompt: "synthetic prompt", response: "synthetic model answer", crmRecord: { name: "Synthetic" },
        email: fixtureAddress, phone: "000-000-0000", consentEvidence: "synthetic consent marker",
        toolArguments: { recipient: fixtureAddress }, requestBody: {}, responseBody: {},
        providerPayload: { token: fakeSecret }, accessToken: fakeSecret, apiKey: fakeSecret,
      };
      for (const [field, value] of Object.entries(fields)) {
        expect(serializeAiTelemetryEvent({ ...usage, [field]: value })).toBeNull();
        expect(serializeAiTelemetryEvent({ ...usage, correlation: { runRef, attemptRef, [field]: value } })).toBeNull();
      }
      expect(serializeAiTelemetryEvent(usage)).not.toContain(fixtureAddress);
      expect(serializeAiTelemetryEvent(usage)).not.toContain(fakeSecret);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("rejects hidden keys, inherited correlation and throwing accessors without reading them", () => {
    const read = vi.fn(() => { throw new Error("Untrusted accessor"); });
    const accessor = Object.defineProperty({ ...usage }, "occurredAt", { enumerable: true, get: read });
    const hidden = Object.defineProperty({ ...usage }, "extra", { value: "private fixture" });
    const symbol = { ...usage, [Symbol("extra")]: "private fixture" };
    const inherited = { ...usage, correlation: Object.create(usage.correlation) };
    const throwingProxy = new Proxy(usage, { getPrototypeOf: read });
    for (const malformed of [accessor, hidden, symbol, inherited, throwingProxy]) {
      expect(serializeAiTelemetryEvent(malformed)).toBeNull();
    }
    expect(read).toHaveBeenCalledTimes(1); // The proxy trap ran, but the accessor did not.
  });

  it("serializes in a stable schema order regardless of input key order", () => {
    const shuffled = {
      estimatedMicroUsd: 7, outputTokens: 0, inputTokens: 25, type: "usage_recorded",
      correlation: { attemptRef, runRef }, occurredAt: common.occurredAt, schemaVersion: 1,
    };
    expect(serializeAiTelemetryEvent(shuffled)).toBe(serializeAiTelemetryEvent(usage));
    expect(serializeAiTelemetryEvent(shuffled)).toBe(JSON.stringify(usage));
  });
});
