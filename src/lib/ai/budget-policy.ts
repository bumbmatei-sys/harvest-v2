import { z } from "zod";

const counter = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const utcInstant = z.iso.datetime({ precision: 3 });
const dayKey = z.iso.date();
const monthKey = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

const usage = z.strictObject({ inputTokens: counter, outputTokens: counter });
const price = z.strictObject({
  inputMicroUsdPerMillion: counter,
  outputMicroUsdPerMillion: counter,
});
const totals = z.strictObject({ tokens: counter, microUsd: counter });
const periodLimit = totals.partial();
const policy = z.strictObject({
  maxInputTokens: counter.optional(),
  maxOutputTokens: counter.optional(),
  maxEstimatedMicroUsd: counter.optional(),
  dailyPerson: periodLimit.optional(),
  monthlyMinistry: periodLimit.optional(),
  maxConcurrentMinistryRuns: counter.optional(),
  maxToolSteps: counter.optional(),
});

const reservationDetails = {
  estimated: usage,
  price,
  toolSteps: counter,
  // The attempt's maximum output tokens. The output estimate must cover it, so output cannot overrun the reservation.
  outputTokenCap: counter,
};
/** Unknown usage older than this settles at the reserved amount instead of staying held. */
export const PENDING_USAGE_TTL_MS = 24 * 60 * 60 * 1000;
const reservationSchema = z.strictObject({
  ...reservationDetails,
  reservedAt: utcInstant,
  day: dayKey,
  month: monthKey,
}).refine((value) => value.day.slice(0, 7) === value.month && value.reservedAt.slice(0, 10) === value.day
  && value.estimated.outputTokens >= value.outputTokenCap);

const reservationInput = z.strictObject({
  now: utcInstant,
  policy,
  proposed: z.strictObject(reservationDetails),
  counters: z.strictObject({
    // Both totals include outstanding reservations in the specified window.
    personDay: z.strictObject({ day: dayKey, totals }),
    ministryMonth: z.strictObject({ month: monthKey, totals }),
    activeMinistryRuns: counter,
  }),
});

const settlementInput = z.strictObject({
  reservation: reservationSchema,
  status: z.enum(["succeeded", "failed", "cancelled"]),
  // Null means the authoritative usage is still unknown. Zero usage is explicit.
  actual: usage.nullable(),
  // The trusted clock. With unknown usage past PENDING_USAGE_TTL_MS, the reservation is charged in full.
  now: utcInstant.optional(),
});

type Totals = z.infer<typeof totals>;
/** Charged minus reserved. Negative when the reservation was larger than the charge. */
type SignedTotals = { tokens: number; microUsd: number };
type Reservation = z.infer<typeof reservationSchema>;
type InvalidUsage = { code: "invalid_usage_input" };
type ReservationOutcome =
  | { code: "allowed"; reservation: Reservation; reserved: Totals }
  | { code: "request_too_large"; limit: "input_tokens" | "output_tokens" | "estimated_cost" }
  | { code: "daily_limit_reached" | "ministry_budget_reached"; limit: "tokens" | "cost" }
  | { code: "concurrency_limit_reached" | "tool_step_limit_reached" }
  | InvalidUsage;

type SettlementOutcome =
  | { code: "usage_pending" }
  | { code: "settled"; status: "succeeded" | "failed" | "cancelled"; day: string; month: string;
      usage: "reported" | "expired_unknown";
      reserved: Totals; charged: Totals; delta: SignedTotals;
      overruns: { inputTokens: boolean; outputTokens: boolean; cost: boolean } }
  | InvalidUsage;

const ONE_MILLION = 1_000_000n;
const MAX_COUNTER = BigInt(Number.MAX_SAFE_INTEGER);

function calculateTotals(tokens: z.infer<typeof usage>, rates: z.infer<typeof price>): Totals | null {
  const count = BigInt(tokens.inputTokens) + BigInt(tokens.outputTokens);
  const gross = BigInt(tokens.inputTokens) * BigInt(rates.inputMicroUsdPerMillion)
    + BigInt(tokens.outputTokens) * BigInt(rates.outputMicroUsdPerMillion);
  const microUsd = (gross + ONE_MILLION - 1n) / ONE_MILLION;
  if (count > MAX_COUNTER || microUsd > MAX_COUNTER) return null;
  return { tokens: Number(count), microUsd: Number(microUsd) };
}

function addTotals(left: Totals, right: Totals): Totals | null {
  const tokens = left.tokens + right.tokens;
  const microUsd = left.microUsd + right.microUsd;
  if (!Number.isSafeInteger(tokens) || !Number.isSafeInteger(microUsd)) return null;
  return { tokens, microUsd };
}

function exceeds(value: number, limit: number | undefined): boolean {
  return limit !== undefined && value > limit;
}

export function evaluateAiReservation(input: unknown): ReservationOutcome {
  const parsed = reservationInput.safeParse(input);
  if (!parsed.success) return { code: "invalid_usage_input" };
  const { now, policy: limits, proposed, counters } = parsed.data;
  const day = now.slice(0, 10);
  const month = now.slice(0, 7);
  if (counters.personDay.day !== day || counters.ministryMonth.month !== month
    || proposed.estimated.outputTokens < proposed.outputTokenCap) {
    return { code: "invalid_usage_input" };
  }

  if (counters.personDay.totals.tokens > counters.ministryMonth.totals.tokens
    || counters.personDay.totals.microUsd > counters.ministryMonth.totals.microUsd) {
    return { code: "invalid_usage_input" };
  }

  const reserved = calculateTotals(proposed.estimated, proposed.price);
  if (!reserved || counters.activeMinistryRuns === Number.MAX_SAFE_INTEGER) {
    return { code: "invalid_usage_input" };
  }
  const daily = addTotals(counters.personDay.totals, reserved);
  const monthly = addTotals(counters.ministryMonth.totals, reserved);
  if (!daily || !monthly) return { code: "invalid_usage_input" };

  if (exceeds(proposed.estimated.inputTokens, limits.maxInputTokens)) {
    return { code: "request_too_large", limit: "input_tokens" };
  }
  if (exceeds(proposed.estimated.outputTokens, limits.maxOutputTokens)) {
    return { code: "request_too_large", limit: "output_tokens" };
  }
  if (exceeds(reserved.microUsd, limits.maxEstimatedMicroUsd)) {
    return { code: "request_too_large", limit: "estimated_cost" };
  }
  if (exceeds(daily.tokens, limits.dailyPerson?.tokens)) {
    return { code: "daily_limit_reached", limit: "tokens" };
  }
  if (exceeds(daily.microUsd, limits.dailyPerson?.microUsd)) {
    return { code: "daily_limit_reached", limit: "cost" };
  }
  if (exceeds(monthly.tokens, limits.monthlyMinistry?.tokens)) {
    return { code: "ministry_budget_reached", limit: "tokens" };
  }
  if (exceeds(monthly.microUsd, limits.monthlyMinistry?.microUsd)) {
    return { code: "ministry_budget_reached", limit: "cost" };
  }
  if (exceeds(counters.activeMinistryRuns + 1, limits.maxConcurrentMinistryRuns)) {
    return { code: "concurrency_limit_reached" };
  }
  if (exceeds(proposed.toolSteps, limits.maxToolSteps)) {
    return { code: "tool_step_limit_reached" };
  }
  return { code: "allowed", reservation: { ...proposed, reservedAt: now, day, month }, reserved };
}

const toolStepInput = z.strictObject({
  reservation: reservationSchema,
  completed: counter,
});

export function evaluateAiToolStep(input: unknown):
  { code: "allowed" | "tool_step_limit_reached" } | InvalidUsage {
  const parsed = toolStepInput.safeParse(input);
  if (!parsed.success) return { code: "invalid_usage_input" };
  const { reservation, completed } = parsed.data;
  if (!calculateTotals(reservation.estimated, reservation.price)) return { code: "invalid_usage_input" };
  return completed < reservation.toolSteps ? { code: "allowed" } : { code: "tool_step_limit_reached" };
}

export function settleAiReservation(input: unknown): SettlementOutcome {
  const parsed = settlementInput.safeParse(input);
  if (!parsed.success) return { code: "invalid_usage_input" };
  const { reservation, status, actual, now } = parsed.data;
  const reserved = calculateTotals(reservation.estimated, reservation.price);
  if (!reserved) return { code: "invalid_usage_input" };
  if (now !== undefined && Date.parse(now) < Date.parse(reservation.reservedAt)) return { code: "invalid_usage_input" };
  const expired = actual === null && now !== undefined
    && Date.parse(now) - Date.parse(reservation.reservedAt) >= PENDING_USAGE_TTL_MS;
  if (actual === null && !expired) return { code: "usage_pending" };
  const charged = actual === null ? reserved : calculateTotals(actual, reservation.price);
  if (!charged) return { code: "invalid_usage_input" };
  const reported = actual ?? reservation.estimated;

  return {
    code: "settled",
    status,
    day: reservation.day,
    month: reservation.month,
    usage: actual === null ? "expired_unknown" : "reported",
    reserved,
    charged,
    delta: { tokens: charged.tokens - reserved.tokens, microUsd: charged.microUsd - reserved.microUsd },
    overruns: {
      inputTokens: reported.inputTokens > reservation.estimated.inputTokens,
      outputTokens: reported.outputTokens > reservation.estimated.outputTokens,
      cost: charged.microUsd > reserved.microUsd,
    },
  };
}
