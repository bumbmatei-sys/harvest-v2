import "server-only";

import { and, eq, sql } from "drizzle-orm";
import type { Database, Transaction } from "../../db/client";
import { aiUsageReservations } from "../../db/schema";
import { evaluateAiReservation, evaluateAiToolStep, PENDING_USAGE_TTL_MS, settleAiReservation } from "../../lib/ai/budget-policy";
import { ASSISTANT_USAGE_POLICY, type AssistantUsagePolicy } from "./config";
import { withAssistantMember } from "./conversations";

/**
 * AI-1c: durable reservations against the pure policy in src/lib/ai/budget-policy.ts.
 *
 * - Totals are sums over content-free reservation rows (reserved while held, charged once settled). There is no counter to reset.
 * - Every reservation and settlement in a ministry serializes on one transaction-scoped advisory lock, so concurrent runs cannot
 *   both pass a cap. The database clock supplies every time; callers never pass one.
 * - A run attempt reserves once: a retry with the same run and attempt returns the existing reservation and counts nothing again,
 *   even if it carries different estimates (the first reservation stands).
 * - Lock order: the ministry lock first, then a reservation row. Callers take their conversation and run locks before calling.
 * - A slot that is never released stops counting after ASSISTANT_SLOT_MINUTES, so a crashed run cannot block the ministry.
 */
export const ASSISTANT_SLOT_MINUTES = 15;

export type UsageScope = { tenantId: string; ownerId: string };
export type UsagePrice = { inputMicroUsdPerMillion: number; outputMicroUsdPerMillion: number };
export type UsageAttempt = { runId: string; attempt: number };
export type ReservationRequest = UsageAttempt & {
  /** Estimated from the actual prompt by the caller (an upper bound is safest). */
  inputTokens: number;
  /** The selected model's configured maximum output tokens, never a request value. */
  outputTokenCap: number;
  price: UsagePrice;
  toolSteps: number;
};
export type ReservationOutcome = ReturnType<typeof evaluateAiReservation>["code"] | "already_reserved" | "already_settled";

const ministryLock = (tx: Transaction, tenantId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["assistant-usage", tenantId])}, 0))`);

/** Fails closed: an unset cap would mean "unlimited" to the policy library. */
function checkedPolicy(policy: AssistantUsagePolicy) {
  const values = [policy.maxInputTokens, policy.maxOutputTokens, policy.maxEstimatedMicroUsd, policy.dailyPerson.tokens,
    policy.dailyPerson.microUsd, policy.monthlyMinistry.tokens, policy.monthlyMinistry.microUsd, policy.maxConcurrentMinistryRuns, policy.maxToolSteps];
  if (!values.every(value => Number.isSafeInteger(value) && value >= 0)) throw new Error("AI_USAGE_POLICY_INVALID");
  return policy;
}

// Charged once settled, otherwise the full reservation (which also covers unknown usage past its 24-hour hold).
const spent = (column: "tokens" | "micro_usd") => sql.raw(
  `coalesce(sum(case when status = 'settled' then charged_${column} else reserved_${column} end), 0)::text`);

async function windowTotals(tx: Transaction, { tenantId, ownerId }: UsageScope) {
  const { rows: [clock] } = await tx.execute<{ now: string; day: string; month: string }>(sql`
    select to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as now,
      to_char(now() at time zone 'UTC', 'YYYY-MM-DD') as day, to_char(now() at time zone 'UTC', 'YYYY-MM') as month`);
  const { rows: [person] } = await tx.execute<{ tokens: string; micro_usd: string }>(sql`
    select ${spent("tokens")} as tokens, ${spent("micro_usd")} as micro_usd from ${aiUsageReservations}
    where tenant_id = ${tenantId} and owner_id = ${ownerId} and day = (timezone('UTC', now()))::date`);
  const { rows: [ministry] } = await tx.execute<{ tokens: string; micro_usd: string }>(sql`
    select ${spent("tokens")} as tokens, ${spent("micro_usd")} as micro_usd from ${aiUsageReservations}
    where tenant_id = ${tenantId} and month = (date_trunc('month', timezone('UTC', now())))::date`);
  // Not limited to this month: runs reserved just before a month boundary still hold their slots after it.
  const { rows: [slots] } = await tx.execute<{ active: string }>(sql`
    select count(*)::text as active from ${aiUsageReservations}
    where tenant_id = ${tenantId} and slot_released_at is null
      and reserved_at > now() - ${ASSISTANT_SLOT_MINUTES} * interval '1 minute'`);
  return {
    now: clock.now, day: clock.day, month: clock.month,
    person: { tokens: Number(person.tokens), microUsd: Number(person.micro_usd) },
    ministry: { tokens: Number(ministry.tokens), microUsd: Number(ministry.micro_usd) },
    activeRuns: Number(slots.active),
  };
}

/**
 * Reserves the worst case for one attempt before any model call. Runs inside the caller's withTenant transaction for the
 * reserving person, who must be a current owner or admin (the row policy checks it again).
 */
export async function reserveAssistantUsage(tx: Transaction, scope: UsageScope, request: ReservationRequest,
  policy: AssistantUsagePolicy = ASSISTANT_USAGE_POLICY): Promise<{ code: ReservationOutcome; reservationId?: string; limit?: string }> {
  const limits = checkedPolicy(policy);
  await ministryLock(tx, scope.tenantId);
  const [existing] = await tx.select({ id: aiUsageReservations.id, status: aiUsageReservations.status }).from(aiUsageReservations)
    .where(attemptRow(scope, request));
  if (existing) return { code: existing.status === "held" ? "already_reserved" : "already_settled", reservationId: existing.id };

  const totals = await windowTotals(tx, scope);
  const proposed = {
    estimated: { inputTokens: request.inputTokens, outputTokens: request.outputTokenCap },
    price: request.price, toolSteps: request.toolSteps, outputTokenCap: request.outputTokenCap,
  };
  const outcome = evaluateAiReservation({
    now: totals.now, policy: limits, proposed,
    counters: {
      personDay: { day: totals.day, totals: totals.person },
      ministryMonth: { month: totals.month, totals: totals.ministry },
      activeMinistryRuns: totals.activeRuns,
    },
  });
  if (outcome.code !== "allowed") return outcome;
  // Explicit columns keep the time, status and settlement fields with the database and the guard trigger.
  const { rows: [row] } = await tx.execute<{ id: string }>(sql`
    insert into ${aiUsageReservations} (tenant_id, owner_id, run_id, attempt, estimated_input_tokens, estimated_output_tokens,
      output_token_cap, input_micro_usd_per_million, output_micro_usd_per_million, tool_steps, reserved_tokens, reserved_micro_usd)
    values (${scope.tenantId}, ${scope.ownerId}, ${request.runId}, ${request.attempt}, ${proposed.estimated.inputTokens},
      ${proposed.estimated.outputTokens}, ${proposed.outputTokenCap}, ${proposed.price.inputMicroUsdPerMillion},
      ${proposed.price.outputMicroUsdPerMillion}, ${proposed.toolSteps}, ${outcome.reserved.tokens}, ${outcome.reserved.microUsd})
    returning id`);
  return { code: "allowed", reservationId: row.id };
}

function attemptRow({ tenantId, ownerId }: UsageScope, { runId, attempt }: UsageAttempt) {
  return and(eq(aiUsageReservations.tenantId, tenantId), eq(aiUsageReservations.ownerId, ownerId),
    eq(aiUsageReservations.runId, runId), eq(aiUsageReservations.attempt, attempt));
}

const reservationFields = {
  id: aiUsageReservations.id, status: aiUsageReservations.status, toolSteps: aiUsageReservations.toolSteps,
  toolStepsUsed: aiUsageReservations.toolStepsUsed, outputTokenCap: aiUsageReservations.outputTokenCap,
  estimatedInputTokens: aiUsageReservations.estimatedInputTokens, estimatedOutputTokens: aiUsageReservations.estimatedOutputTokens,
  inputPrice: aiUsageReservations.inputMicroUsdPerMillion, outputPrice: aiUsageReservations.outputMicroUsdPerMillion,
  // Rounded up to the millisecond, so the library's millisecond comparison never declares unknown usage expired before the
  // database's exact 24-hour check would accept it.
  reservedAt: sql<string>`to_char(date_trunc('milliseconds', ${aiUsageReservations.reservedAt} + interval '999 microseconds') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
};
type ReservationRow = {
  id: string; status: string; toolSteps: number; toolStepsUsed: number; outputTokenCap: number; estimatedInputTokens: number;
  estimatedOutputTokens: number; inputPrice: number; outputPrice: number; reservedAt: string;
};

function libraryReservation(row: ReservationRow) {
  return {
    estimated: { inputTokens: row.estimatedInputTokens, outputTokens: row.estimatedOutputTokens },
    price: { inputMicroUsdPerMillion: row.inputPrice, outputMicroUsdPerMillion: row.outputPrice },
    toolSteps: row.toolSteps, outputTokenCap: row.outputTokenCap,
    reservedAt: row.reservedAt, day: row.reservedAt.slice(0, 10), month: row.reservedAt.slice(0, 7),
  };
}

async function lockReservation(tx: Transaction, scope: UsageScope, attempt: UsageAttempt) {
  const [row] = await tx.select(reservationFields).from(aiUsageReservations).where(attemptRow(scope, attempt)).for("update");
  return row as ReservationRow | undefined;
}

/** Takes the next tool step against the reservation's accepted allowance, one step at a time. */
export async function allocateAssistantToolStep(tx: Transaction, scope: UsageScope, attempt: UsageAttempt) {
  await ministryLock(tx, scope.tenantId);
  const row = await lockReservation(tx, scope, attempt);
  if (!row) return { code: "not_reserved" as const };
  if (row.status !== "held") return { code: "already_settled" as const };
  const outcome = evaluateAiToolStep({ reservation: libraryReservation(row), completed: row.toolStepsUsed });
  if (outcome.code !== "allowed") return outcome;
  await tx.update(aiUsageReservations).set({ toolStepsUsed: row.toolStepsUsed + 1 }).where(attemptRow(scope, attempt));
  return outcome;
}

export type SettlementRequest = UsageAttempt & {
  status: "succeeded" | "failed" | "cancelled";
  /** Null when the provider has not reported usage. Zero must be reported explicitly. */
  actual: { inputTokens: number; outputTokens: number } | null;
  releaseSlot?: boolean;
};

/**
 * Settles an attempt exactly once. Reported usage is charged in full, even above the reservation. Unknown usage stays held until
 * 24 hours after the reservation and is then charged at the reserved amount.
 */
export async function settleAssistantUsage(tx: Transaction, scope: UsageScope, request: SettlementRequest) {
  await ministryLock(tx, scope.tenantId);
  const row = await lockReservation(tx, scope, request);
  if (!row) return { code: "not_reserved" as const };
  if (request.releaseSlot) await releaseSlot(tx, scope, request);
  if (row.status === "settled") return { code: "already_settled" as const };
  const { rows: [clock] } = await tx.execute<{ now: string }>(sql`
    select to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as now`);
  const outcome = settleAiReservation({ reservation: libraryReservation(row), status: request.status, actual: request.actual, now: clock.now });
  if (outcome.code !== "settled") return outcome;
  await tx.update(aiUsageReservations).set({
    status: "settled", runStatus: outcome.status, usage: outcome.usage,
    actualInputTokens: request.actual?.inputTokens ?? null, actualOutputTokens: request.actual?.outputTokens ?? null,
    chargedTokens: outcome.charged.tokens, chargedMicroUsd: outcome.charged.microUsd,
    // The guard trigger replaces this with the database clock.
    settledAt: sql`clock_timestamp()`,
  }).where(attemptRow(scope, request));
  return { code: "settled" as const, usage: outcome.usage, charged: outcome.charged, delta: outcome.delta, overruns: outcome.overruns };
}

async function releaseSlot(tx: Transaction, scope: UsageScope, attempt: UsageAttempt) {
  await tx.update(aiUsageReservations).set({ slotReleasedAt: sql`clock_timestamp()` })
    .where(and(attemptRow(scope, attempt), sql`${aiUsageReservations.slotReleasedAt} is null`));
}

/** A terminal run frees its concurrency slot even while its usage is still pending. Idempotent. */
export async function releaseAssistantSlot(tx: Transaction, scope: UsageScope, attempt: UsageAttempt) {
  await ministryLock(tx, scope.tenantId);
  await releaseSlot(tx, scope, attempt);
}

/**
 * Settles this person's reservations whose usage never arrived, once their 24-hour hold has passed. Totals already count them
 * at the reserved amount, so this is bookkeeping. The run's own outcome is unknown here and is recorded as failed.
 */
export async function settleExpiredAssistantUsage(tx: Transaction, scope: UsageScope) {
  const rows = await tx.select({ runId: aiUsageReservations.runId, attempt: aiUsageReservations.attempt }).from(aiUsageReservations)
    .where(and(eq(aiUsageReservations.tenantId, scope.tenantId), eq(aiUsageReservations.ownerId, scope.ownerId),
      eq(aiUsageReservations.status, "held"),
      sql`${aiUsageReservations.reservedAt} <= clock_timestamp() - ${PENDING_USAGE_TTL_MS} * interval '1 millisecond'`))
    .limit(100);
  for (const row of rows) await settleAssistantUsage(tx, scope, { ...row, status: "failed", actual: null, releaseSlot: true });
  return rows.length;
}

/**
 * What a person may see: their own spend today against the daily cap, and the ministry's monthly total against its cap. Only
 * owners and admins use the assistant (founder decision, 1 Dec 2026), and the AI plan lets owners and admins see aggregates.
 * No one sees another person's usage or any run detail.
 */
export function readAssistantUsage(db: Database, actor: string, workspace: string) {
  return withAssistantMember(db, actor, workspace, async (tx, tenantId) => {
    const totals = await windowTotals(tx, { tenantId, ownerId: actor });
    const policy = checkedPolicy(ASSISTANT_USAGE_POLICY);
    return {
      day: totals.day,
      person: { ...totals.person, limits: { ...policy.dailyPerson } },
      ministry: { month: totals.month, ...totals.ministry, limits: { ...policy.monthlyMinistry } },
    };
  });
}
