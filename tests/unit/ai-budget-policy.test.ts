import { describe, expect, it } from "vitest";
import { evaluateAiReservation, evaluateAiToolStep, settleAiReservation } from "@/lib/ai/budget-policy";

function request() {
  return {
    now: "2026-12-01T00:00:00.000Z",
    proposed: {
      estimated: { inputTokens: 10, outputTokens: 5 },
      price: { inputMicroUsdPerMillion: 1_000_000, outputMicroUsdPerMillion: 2_000_000 },
      toolSteps: 2,
      outputTokenCap: 5,
    },
    policy: {
      maxInputTokens: 10, maxOutputTokens: 5, maxEstimatedMicroUsd: 20,
      dailyPerson: { tokens: 30, microUsd: 25 }, monthlyMinistry: { tokens: 55, microUsd: 70 },
      maxConcurrentMinistryRuns: 2, maxToolSteps: 2,
    },
    counters: {
      personDay: { day: "2026-12-01", totals: { tokens: 15, microUsd: 5 } },
      ministryMonth: { month: "2026-12", totals: { tokens: 40, microUsd: 50 } },
      activeMinistryRuns: 1,
    },
  };
}

function reservedRequest() {
  const result = evaluateAiReservation(request());
  if (result.code !== "allowed") throw new Error("Expected an allowed reservation");
  return result.reservation;
}

describe("AI usage reservations", () => {
  it("allows equality at every cap deterministically and leaves omitted caps off", () => {
    const input = request();
    const result = evaluateAiReservation(input);
    expect(result).toMatchObject({ code: "allowed", reserved: { tokens: 15, microUsd: 20 } });
    expect(evaluateAiReservation(structuredClone(input))).toEqual(result);
    expect(evaluateAiReservation({ ...input, policy: {} })).toEqual(result);
  });

  it.each([
    [{ maxInputTokens: 9 }, { code: "request_too_large", limit: "input_tokens" }],
    [{ maxOutputTokens: 4 }, { code: "request_too_large", limit: "output_tokens" }],
    [{ maxEstimatedMicroUsd: 19 }, { code: "request_too_large", limit: "estimated_cost" }],
    [{ dailyPerson: { tokens: 29 } }, { code: "daily_limit_reached", limit: "tokens" }],
    [{ dailyPerson: { microUsd: 24 } }, { code: "daily_limit_reached", limit: "cost" }],
    [{ monthlyMinistry: { tokens: 54 } }, { code: "ministry_budget_reached", limit: "tokens" }],
    [{ monthlyMinistry: { microUsd: 69 } }, { code: "ministry_budget_reached", limit: "cost" }],
    [{ maxConcurrentMinistryRuns: 1 }, { code: "concurrency_limit_reached" }],
    [{ maxConcurrentMinistryRuns: 0 }, { code: "concurrency_limit_reached" }],
    [{ maxToolSteps: 1 }, { code: "tool_step_limit_reached" }],
  ])("returns a specific outcome for a lower cap %j", (policy, expected) => {
    expect(evaluateAiReservation({ ...request(), policy })).toEqual(expected);
  });

  it.each([-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "10", null])(
    "rejects malformed or out-of-range usage %s",
    (value) => {
      const proposed = request().proposed;
      expect(evaluateAiReservation({ ...request(), proposed: {
        ...proposed, estimated: { ...proposed.estimated, inputTokens: value },
      } })).toEqual({ code: "invalid_usage_input" });
    },
  );

  it("rejects unknown fields and combined token, price or counter overflow", () => {
    const input = request();
    expect(evaluateAiReservation({ ...input, actor: "invented" })).toEqual({ code: "invalid_usage_input" });
    expect(evaluateAiReservation({ ...input, policy: { maxDollars: 2 } })).toEqual({ code: "invalid_usage_input" });
    input.proposed.estimated.inputTokens = Number.MAX_SAFE_INTEGER;
    expect(evaluateAiReservation(input)).toEqual({ code: "invalid_usage_input" });
    input.proposed.estimated.outputTokens = 0;
    input.proposed.price.inputMicroUsdPerMillion = Number.MAX_SAFE_INTEGER;
    expect(evaluateAiReservation(input)).toEqual({ code: "invalid_usage_input" });
    input.proposed.price.inputMicroUsdPerMillion = 0;
    expect(evaluateAiReservation(input)).toEqual({ code: "invalid_usage_input" });
    const concurrency = request();
    concurrency.counters.activeMinistryRuns = Number.MAX_SAFE_INTEGER;
    expect(evaluateAiReservation(concurrency)).toEqual({ code: "invalid_usage_input" });
  });

  it("rejects a person/day subset larger than the ministry/month totals", () => {
    const input = request();
    input.counters.personDay.totals = { tokens: 41, microUsd: 5 };
    expect(evaluateAiReservation(input)).toEqual({ code: "invalid_usage_input" });
    input.counters.personDay.totals = { tokens: 15, microUsd: 51 };
    expect(evaluateAiReservation(input)).toEqual({ code: "invalid_usage_input" });
  });

  it("handles UTC day and month rollover without losing active runs", () => {
    const input = request();
    input.now = "2026-11-30T23:59:59.999Z";
    expect(evaluateAiReservation(input)).toEqual({ code: "invalid_usage_input" });
    input.counters.personDay.day = "2026-11-30";
    input.counters.ministryMonth.month = "2026-11";
    expect(evaluateAiReservation(input)).toMatchObject({
      code: "allowed", reservation: { day: "2026-11-30", month: "2026-11" },
    });
    input.now = "2026-12-01T00:00:00.000Z";
    expect(evaluateAiReservation(input)).toEqual({ code: "invalid_usage_input" });
    input.counters.personDay.day = "2026-12-01";
    expect(evaluateAiReservation(input)).toEqual({ code: "invalid_usage_input" });
    input.counters.ministryMonth.month = "2026-12";
    input.policy.maxConcurrentMinistryRuns = 1;
    expect(evaluateAiReservation(input)).toEqual({ code: "concurrency_limit_reached" });
    input.now = "2026-12-02T00:00:00.000Z";
    expect(evaluateAiReservation(input)).toEqual({ code: "invalid_usage_input" });
    expect(evaluateAiReservation({ ...input, now: "2026-12-01T00:00:00.000+00:00" }))
      .toEqual({ code: "invalid_usage_input" });
  });

  it("enforces explicit zero and rounds combined prices up once", () => {
    const input = request();
    input.proposed.estimated = { inputTokens: 1, outputTokens: 1 };
    input.proposed.outputTokenCap = 1;
    input.proposed.price = { inputMicroUsdPerMillion: 1, outputMicroUsdPerMillion: 999_999 };
    expect(evaluateAiReservation(input)).toMatchObject({ code: "allowed", reserved: { microUsd: 1 } });
    input.proposed.price.inputMicroUsdPerMillion = 2;
    expect(evaluateAiReservation(input)).toMatchObject({ code: "allowed", reserved: { microUsd: 2 } });
    expect(evaluateAiReservation({ ...input, policy: { maxEstimatedMicroUsd: 0 } }))
      .toEqual({ code: "request_too_large", limit: "estimated_cost" });
    input.proposed.estimated = { inputTokens: 0, outputTokens: 0 };
    input.proposed.outputTokenCap = 0;
    expect(evaluateAiReservation({ ...input, policy: { maxEstimatedMicroUsd: 0 } }))
      .toMatchObject({ code: "allowed", reserved: { microUsd: 0 } });
  });

  it("checks tool steps against the accepted allowance", () => {
    const reservation = reservedRequest();
    expect(evaluateAiToolStep({ reservation, completed: 1 })).toEqual({ code: "allowed" });
    expect(evaluateAiToolStep({ reservation, completed: 2 })).toEqual({ code: "tool_step_limit_reached" });
    expect(evaluateAiToolStep({ reservation, completed: -1 })).toEqual({ code: "invalid_usage_input" });
    expect(evaluateAiToolStep({ reservation: {
      ...reservation, estimated: { inputTokens: Number.MAX_SAFE_INTEGER, outputTokens: 1 },
    }, completed: 0 })).toEqual({ code: "invalid_usage_input" });
  });
});

describe("AI usage settlement", () => {
  it("releases the excess reservation and pins the original window and price", () => {
    expect(settleAiReservation({
      reservation: reservedRequest(), status: "succeeded", actual: { inputTokens: 6, outputTokens: 2 }, now: "2026-12-01T01:00:00.000Z",
    })).toEqual({
      code: "settled", status: "succeeded", day: "2026-12-01", month: "2026-12", usage: "reported",
      reserved: { tokens: 15, microUsd: 20 }, charged: { tokens: 8, microUsd: 10 },
      delta: { tokens: -7, microUsd: -10 }, overruns: { inputTokens: false, outputTokens: false, cost: false },
    });
  });

  it.each(["succeeded", "failed", "cancelled"])("charges usage above estimate for %s", (status) => {
    expect(settleAiReservation({
      reservation: reservedRequest(), status, actual: { inputTokens: 10, outputTokens: 6 }, now: "2026-12-01T01:00:00.000Z",
    })).toMatchObject({
      code: "settled", status, charged: { tokens: 16, microUsd: 22 },
      delta: { tokens: 1, microUsd: 2 }, overruns: { inputTokens: false, outputTokens: true, cost: true },
    });
  });

  it("requires the reservation to cover the attempt's maximum output", () => {
    const input = request();
    input.proposed.outputTokenCap = 6;
    expect(evaluateAiReservation(input)).toEqual({ code: "invalid_usage_input" });
    const reservation = reservedRequest();
    expect(settleAiReservation({ reservation: { ...reservation, outputTokenCap: 6 }, status: "succeeded",
      actual: { inputTokens: 1, outputTokens: 1 }, now: "2026-12-01T01:00:00.000Z" })).toEqual({ code: "invalid_usage_input" });
  });

  it("charges the full reservation once unknown usage has been pending for a day", () => {
    const reservation = reservedRequest();
    const settle = (now: string) => settleAiReservation({ reservation, status: "failed", actual: null, now });
    expect(settle("2026-12-01T23:59:59.999Z")).toEqual({ code: "usage_pending" });
    expect(settle("2026-12-02T00:00:00.000Z")).toMatchObject({
      code: "settled", usage: "expired_unknown", day: "2026-12-01", charged: { tokens: 15, microUsd: 20 },
      delta: { tokens: 0, microUsd: 0 }, overruns: { inputTokens: false, outputTokens: false, cost: false },
    });
    expect(settle("2026-11-30T00:00:00.000Z")).toEqual({ code: "invalid_usage_input" });
    // The trusted clock is required, so a caller cannot skip the expiry by omitting it.
    expect(settleAiReservation({ reservation, status: "failed", actual: null })).toEqual({ code: "invalid_usage_input" });
  });

  it.each(["failed", "cancelled"])("distinguishes known zero from unknown for %s", (status) => {
    const settlement = { reservation: reservedRequest(), status, now: "2026-12-01T01:00:00.000Z" };
    expect(settleAiReservation({ ...settlement, actual: null })).toEqual({ code: "usage_pending" });
    expect(settleAiReservation(settlement)).toEqual({ code: "invalid_usage_input" });
    expect(settleAiReservation({ ...settlement, actual: { inputTokens: 0, outputTokens: 0 } }))
      .toMatchObject({ code: "settled", charged: { tokens: 0, microUsd: 0 }, delta: { tokens: -15, microUsd: -20 } });
  });

  it("rejects malformed settlement and inconsistent reservation windows", () => {
    const reservation = reservedRequest();
    const actual = { inputTokens: 0, outputTokens: 0 };
    expect(settleAiReservation({ reservation, actual, status: "running", now: "2026-12-01T01:00:00.000Z" })).toEqual({ code: "invalid_usage_input" });
    expect(settleAiReservation({ reservation: { ...reservation, day: "2027-01-01" }, actual, status: "failed", now: "2026-12-01T01:00:00.000Z" }))
      .toEqual({ code: "invalid_usage_input" });
    expect(settleAiReservation({
      reservation, actual: { inputTokens: 1, outputTokens: Number.MAX_SAFE_INTEGER }, status: "failed", now: "2026-12-01T01:00:00.000Z",
    })).toEqual({ code: "invalid_usage_input" });
  });
});
