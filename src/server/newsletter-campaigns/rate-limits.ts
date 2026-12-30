import { sql } from "drizzle-orm";
import type { Transaction } from "../../db/client";
import { message } from "../../i18n/messages";
import type { PlanId } from "../../lib/plan-catalog";
import { AccessError } from "../permissions";
import { ministryPlan } from "../plans";

/**
 * Founder-approved per-ministry sending domain quotas by plan.
 * Note: `organization` is the stored id of the "Max" plan in `src/lib/plan-catalog.ts`.
 */
export const NEWSLETTER_DOMAIN_LIMITS: Readonly<Record<PlanId, number>> = {
  free: 0,
  starter: 1,
  pro: 3,
  organization: 5,
};

export const NEWSLETTER_RATE_LIMITS = {
  domainRegister: { action: "domain_register", limit: 5, windowSeconds: 3600 },
  domainVerify: { action: "domain_verify", limit: 5, windowSeconds: 3600 },
  domainReissue: { action: "domain_reissue", limit: 5, windowSeconds: 3600 },
  domainRevoke: { action: "domain_revoke", limit: 5, windowSeconds: 3600 },
  identityCreate: { action: "identity_create", limit: 10, windowSeconds: 3600 },
  sendTest: { action: "send_test", limit: 10, windowSeconds: 3600 },
} as const;

export type NewsletterRateAction = keyof typeof NEWSLETTER_RATE_LIMITS;

type SqlExecutor = Pick<Transaction, "execute">;

/** Returns the maximum number of active (non-revoked) sending domains allowed for a plan. */
export function domainLimitForPlan(plan: PlanId): number {
  return NEWSLETTER_DOMAIN_LIMITS[plan] ?? 0;
}

/**
 * Thin typed wrapper over `public.newsletter_sender_rate_check`.
 * Fails closed: returns 429 when the window is exhausted or the RPC does not return `true`.
 */
export async function checkNewsletterRateLimit(
  tx: SqlExecutor,
  tenantId: string,
  kind: NewsletterRateAction,
): Promise<void> {
  const rule = NEWSLETTER_RATE_LIMITS[kind];
  const { rows } = await tx.execute<{ allowed: boolean }>(
    sql`select public.newsletter_sender_rate_check(${tenantId}::uuid, ${rule.action}, ${rule.limit}::integer, ${rule.windowSeconds}::integer) as allowed`,
  );
  if (rows[0]?.allowed !== true) {
    throw new AccessError(429, message("Errors.tooManyRequests"), {
      code: "RATE_LIMITED",
      action: rule.action,
      limit: rule.limit,
      windowSeconds: rule.windowSeconds,
    });
  }
}

/**
 * Enforces the founder-approved sending domain quota for the ministry's plan.
 * Counts only active (non-revoked) domains. Throws `AccessError(403, ..., { reason: "plan_limit" })`.
 */
export async function checkNewsletterDomainQuota(
  tx: Transaction,
  tenantId: string,
  opts?: { enforce?: boolean },
): Promise<{ plan: PlanId; limit: number; used: number }> {
  const { plan, override } = await ministryPlan(tx, tenantId);
  const limit = domainLimitForPlan(plan);
  const { rows } = await tx.execute<{ n: string | number }>(
    sql`select count(*)::int as n from public.newsletter_connections where tenant_id = ${tenantId}::uuid and revoked_at is null`,
  );
  const used = Number(rows[0]?.n ?? 0);
  const enforce = opts?.enforce ?? true;
  if (enforce && override !== "all_features" && used >= limit) {
    throw new AccessError(
      403,
      message("Errors.planLimitReached", { limit, meter: message("NewsletterSender.domains") }),
      { reason: "plan_limit", code: "DOMAIN_QUOTA_EXCEEDED", plan, meter: "sendingDomains", limit, used },
    );
  }
  return { plan, limit, used };
}
