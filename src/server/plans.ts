// Ministry plan usage and entitlements (PR #589 contract, catalog in src/lib/plan-catalog.ts).
//
// Counting contract (each canonical record counts once, from the table that owns it). Every count runs in the ministry_plan_count definer (migration 0244),
// which counts only the signed-in ministry, for every role, so a member's own row visibility never hides records from the cap:
// - seats: workspace members with role owner or admin. Pending invitations are not counted; an accepted admin is re-checked at acceptance.
// - contacts: contacts not erased. Merged or archived-by-erasure records leave the count.
// - activeProjects: campaigns that are active and not archived. Drafts are free to create; activation is the capacity event.
// - tasks: CRM tasks not archived (open and done), including campaign tasks on shared boards. Subtasks are part of their task and never counted separately.
//   Milestones are not tasks and are never counted (migration 0248).
// - communities: communities not archived (drafts count, so a draft cannot evade the cap).
// - communityMembers: distinct people with an active membership in any community of the ministry.
// - courses / digitalProducts: catalog items of that kind not archived.
// - activeEvents: events published. activeForms: CRM hosted forms with a live publication. qrCodes: response links published.
// - activeFundraisers: fundraising campaigns open (published). storageBytes: the sizes of every kind of stored file, counted as the storage limit counts them, without blocked uploads and ones never finished.
// - socialAccounts: social connections active. newsletterSends: deliveries selected this calendar month (UTC), excluding skipped ones.
// - automations: newsletter automations active.
//
// Enforcement: `checkCapacity` runs inside the caller's transaction, takes a per-ministry, per-meter advisory lock so two creates cannot both pass the
// last slot, and refuses only when HARVEST_PLAN_ENFORCEMENT=enforced. Off (the default) nothing is refused.
// Reads, exports, edits that keep a meter at or below its count, erasure, consent withdrawal and unsubscribe are never refused by a plan.
// TODO (PR #589, section 6 "Outreach grace", founder decision open): public intake (newsletter sign-up, hosted CRM form submission, campaign claims,
// church referrals, ads lead conversion) and self-join, ownership transfer create records inside SQL definers and are not refused yet. Do not add a
// grace or overflow path until the founder decides it, and never claim a submitted response was stored when it was not. See docs/setup/plan-enforcement.md.
import { z } from "zod";
import { sql, eq } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { ministryPlanChanges, ministryPlans } from "../db/schema";
import { message, type MessageKey } from "../i18n/messages";
import { planAllowsFeature, planIds, planLimit, exceedsLimit, meterIds, meterState, type FeatureId, type Limit, type MeterId, type MeterState, type PlanId } from "../lib/plan-catalog";
import { audit } from "./audit";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

type Scope = Database | Transaction;
export type MeterUsage = { meter: MeterId; used: number; limit: Limit; state: MeterState };
export type MinistryUsage = { plan: PlanId; override: "all_features" | null; enforced: boolean; meters: Record<MeterId, MeterUsage> };

/**
 * HARVEST_PLAN_ENFORCEMENT=enforced turns capacity refusals on, in every environment. Any other value, including unset, leaves every meter
 * unenforced, which is the default.
 */
export function planEnforcementEnabled(env: Record<string, string | undefined> = process.env) {
  return env.HARVEST_PLAN_ENFORCEMENT === "enforced";
}

/** The ministry's plan. A ministry with no row is on Free (migration 0244 backfills existing ministries). */
export async function ministryPlan(tx: Scope, tenantId: string): Promise<{ plan: PlanId; override: "all_features" | null }> {
  const [row] = await tx.select({ plan: ministryPlans.plan, staffOverride: ministryPlans.staffOverride }).from(ministryPlans).where(eq(ministryPlans.tenantId, tenantId));
  // Harvest's own owner has no limits in the ministries they own (0452); it reads like the staff override, so no screen tells the two apart.
  const lifted = row?.staffOverride === "all_features" || (await scalar(tx, sql`select public.ministry_plan_exempt(${tenantId}::uuid)::int as n`)) === 1;
  return { plan: (row?.plan ?? "free") as PlanId, override: lifted ? "all_features" : null };
}

async function scalar(tx: Scope, query: SQL) {
  const { rows } = await tx.execute<{ n: string | number | null }>(query);
  return Number(rows[0]?.n ?? 0);
}

/** Usage of one meter now. Reads never take the advisory lock; only capacity checks do. */
export async function measureMeter(tx: Scope, tenantId: string, meter: MeterId): Promise<number> {
  // One definer for every meter (migration 0244): it counts the whole ministry whatever the signed-in member can see, and only for that ministry.
  return scalar(tx, sql`select public.ministry_plan_count(${tenantId}::uuid, ${meter}) as n`);
}

/** Every meter of the ministry, with the plan's limit (or unlimited under a staff override). Reading does not refuse anything. */
export async function ministryUsage(tx: Scope, tenantId: string): Promise<MinistryUsage> {
  const { plan, override } = await ministryPlan(tx, tenantId);
  const meterList = sql.join(meterIds.map((m) => sql`${m}`), sql`, `);
  const { rows } = await tx.execute<{ meter: string; n: string | number | null }>(sql`
    select m.meter, public.ministry_plan_count(${tenantId}::uuid, m.meter) as n
    from unnest(array[${meterList}]::text[]) as m(meter)
  `);
  const counts = new Map(rows.map((row) => [row.meter, Number(row.n ?? 0)]));
  const meters = {} as Record<MeterId, MeterUsage>;
  for (const meter of meterIds) {
    const limit: Limit = override ? "unlimited" : planLimit(plan, meter);
    const used = counts.get(meter) ?? 0;
    meters[meter] = { meter, used, limit, state: meterState(used, limit) };
  }
  return { plan, override, enforced: planEnforcementEnabled(), meters };
}

// Meters Free includes at zero: a paid-only feature, refused as a feature rather than as a count.
const paidOnlyMeters = new Set<MeterId>(["socialAccounts", "newsletterSends", "automations", "autoDmRuns", "managedAds"]);
function refusal(meter: MeterId, limit: number, used: number) {
  if (limit === 0 && paidOnlyMeters.has(meter)) {
    return new AccessError(403, message("Errors.planFeatureUnavailable", { feature: message(`Plans.features.${meter}` as MessageKey) }), { reason: "plan_feature", meter });
  }
  return new AccessError(403, message("Errors.planLimitReached", { limit, meter: message(`Plans.meters.${meter}` as MessageKey) }), { reason: "plan_limit", meter, limit, used });
}

/**
 * Checks, and under enforcement reserves, `delta` more of `meter` for the ministry, inside the caller's transaction. Pass delta 0 after a write that
 * may have activated a record, to refuse when the write left the meter over its limit (the caller's transaction then rolls back).
 * Returns the usage after the change, or null when enforcement is off.
 */
export async function checkCapacity(tx: Scope, tenantId: string, meter: MeterId, delta = 1, env: Record<string, string | undefined> = process.env): Promise<MeterUsage | null> {
  if (!Number.isSafeInteger(delta) || delta < 0) throw new RangeError("PLAN_CAPACITY_INVALID");
  if (!planEnforcementEnabled(env)) return null;
  // Serializes capacity checks for one meter of one ministry until this transaction ends, so two requests cannot both pass the last slot.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('ministry_plan_meter'), hashtext(${tenantId}::text || ':' || ${meter}))`);
  const { plan, override } = await ministryPlan(tx, tenantId);
  const limit: Limit = override ? "unlimited" : planLimit(plan, meter);
  const used = await measureMeter(tx, tenantId, meter);
  if (exceedsLimit(used, delta, limit)) throw refusal(meter, limit as number, used);
  return { meter, used: used + delta, limit, state: meterState(used + delta, limit) };
}

/** How many more of `meter` the plan has room for; null when nothing limits it. `lock` holds the meter until the transaction ends, to then create them. */
export async function meterRoom(tx: Scope, tenantId: string, meter: MeterId, lock = false, env: Record<string, string | undefined> = process.env): Promise<number | null> {
  if (!planEnforcementEnabled(env)) return null;
  if (lock) await tx.execute(sql`select pg_advisory_xact_lock(hashtext('ministry_plan_meter'), hashtext(${tenantId}::text || ':' || ${meter}))`);
  const { plan, override } = await ministryPlan(tx, tenantId);
  const limit: Limit = override ? "unlimited" : planLimit(plan, meter);
  return limit === "unlimited" ? null : Math.max(0, limit - await measureMeter(tx, tenantId, meter));
}

/** Refuses a paid-only feature the plan does not include. Enforcement off, or a staff override, refuses nothing. */
export async function requireFeature(tx: Scope, tenantId: string, feature: FeatureId, env: Record<string, string | undefined> = process.env) {
  if (!planEnforcementEnabled(env)) return;
  const { plan, override } = await ministryPlan(tx, tenantId);
  if (override || planAllowsFeature(plan, feature)) return;
  throw new AccessError(403, message("Errors.planFeatureUnavailable", { feature: message(`Plans.features.${feature}` as MessageKey) }), { reason: "plan_feature", feature });
}

const planChange = z.object({ plan: z.enum(planIds) }).strict();

/**
 * Owners change the ministry's plan (permission plan:manage). No route exposes this yet: an upgrade is a paid change and waits for the billing
 * gate (Dodo, after the LLC). Every change is written to ministry_plan_changes and the audit log in the same transaction.
 */
export function changeMinistryPlan(db: Database, userId: string, workspace: string, raw: unknown) {
  const input = planChange.parse(raw);
  return withTenant(db, userId, z.uuid().parse(workspace), "plan:manage", async (tx, tenantId) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('ministry_plan_change'), hashtext(${tenantId}::text))`);
    const { plan: from } = await ministryPlan(tx, tenantId);
    if (from === input.plan) return { plan: from, changed: false as const };
    const now = new Date();
    await tx.insert(ministryPlans).values({ tenantId, plan: input.plan, updatedAt: now })
      .onConflictDoUpdate({ target: ministryPlans.tenantId, set: { plan: input.plan, updatedAt: now } });
    await tx.insert(ministryPlanChanges).values({ tenantId, fromPlan: from, toPlan: input.plan, actorId: userId });
    await audit(tx, tenantId, userId, "ministry.plan_change", tenantId, { from, to: input.plan });
    return { plan: input.plan, changed: true as const };
  });
}

/** The ministry's plan and usage, for owners only (permission plan:read; Settings > Plan and usage). Reading refuses nothing. */
export function getMinistryUsage(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, z.uuid().parse(workspace), "plan:read", (tx, tenantId) => ministryUsage(tx, tenantId));
}

/** Owners and admins take a seat; members, viewers, collaborators and guests do not (the seats meter). */
export function isSeatRole(role: string | null | undefined) {
  return role === "owner" || role === "admin";
}

/**
 * A person who gains an active community membership and has none in any other community of the ministry is one new person for the
 * communityMembers meter (a person in several communities counts once). Call only when a membership is about to become active.
 */
export async function checkNewCommunityMember(tx: Scope, tenantId: string, userId: string, env: Record<string, string | undefined> = process.env) {
  if (!planEnforcementEnabled(env)) return null;
  const { rows } = await tx.execute<{ n: number }>(sql`select 1 as n from community_memberships
    where tenant_id = ${tenantId}::uuid and user_id = ${userId} and status = 'active' limit 1`);
  if (rows.length) return null;
  return checkCapacity(tx, tenantId, "communityMembers", 1, env);
}
