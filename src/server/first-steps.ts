import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { ministryFirstSteps, workspaces } from "../db/schema";
import { firstStepIds, nextStepIds, stepNeeds, stepPaths, type StepId } from "../lib/first-steps";
import { goalIds, type GoalId } from "../lib/first-run";
import { addSteps } from "./steps-done";
import { AccessError, can } from "./permissions";
import type { NavFeature } from "../lib/navigation";
import { message } from "../i18n/messages";
import { withTenant } from "./tenancy";

export type FirstSteps = { goal: GoalId | null; list: "first" | "next"; steps: { id: StepId; done: boolean; href: string }[] };

const uuid = z.uuid();
const manages = (role: string) => role === "owner" || role === "admin";

/**
 * The card for an owner or admin of a ministry made at the start (0348): null for anyone else, for ministries from before (no row), when hidden and when every
 * step is done. The ticks are one query over the ministry's own records; what was once seen done is kept (`stepsDone`). `features` are the areas switched on here (all, when not given).
 */
export function firstSteps(db: Database, userId: string, workspace: string, features?: readonly NavFeature[]): Promise<FirstSteps | null> {
  return withTenant(db, userId, uuid.parse(workspace), "workspace:read", async (tx, tenantId, role) => {
    if (!manages(role)) return null;
    const [row] = await tx.select({ goal: ministryFirstSteps.goal, hiddenAt: ministryFirstSteps.hiddenAt, next: ministryFirstSteps.nextSteps, seen: ministryFirstSteps.stepsDone, audience: workspaces.audience })
      .from(ministryFirstSteps).innerJoin(workspaces, eq(workspaces.tenantId, ministryFirstSteps.tenantId)).where(eq(ministryFirstSteps.tenantId, tenantId));
    if (!row || row.hiddenAt) return null;
    const exists = (table: string, more = "") => sql.raw(`exists (select 1 from ${table} where tenant_id = '${tenantId}'${more})`);
    const [done] = (await tx.execute<Record<StepId, boolean>>(sql`select
      ${exists("contacts", " and erased_at is null")} as "people",
      ${exists("form_versions", " and status = 'published'")} as "form",
      ${exists("crm_tasks", " and contact_id is not null")} as "followUp",
      (${exists("workspace_invitations", " and status <> 'revoked'")} or (select count(*) from workspace_members where tenant_id = ${tenantId}) > 1) as "team",
      public.ministry_first_event(${tenantId}::uuid) as "event",
      public.ministry_plan_count(${tenantId}::uuid, 'activeEvents') > 0 as "share",
      ${exists("giving_methods", " and enabled")} as "ways",
      ${exists("giving_ledger_entries", " and kind = 'gift'")} as "gift",
      ${exists("giving_receipt_settings", " and footer <> ''")} as "receipt",
      ${exists("communities")} as "community",
      ${exists("community_posts", " and removed_at is null")} as "post",
      public.ministry_plan_count(${tenantId}::uuid, 'communityMembers') > 1 as "invite",
      ${exists("bio_pages", " and status = 'published'")} as "page",
      ${exists("catalog_items", " and kind = 'course'")} as "course",
      ${exists("newsletter_campaigns")} as "partners",
      ${exists("ministry_locations", " and (jsonb_array_length(service_times) > 0 or jsonb_array_length(services) > 0)")} or ${exists("ministry_profile_fields", " and field = 'serviceTimes'")} as "times",
      ${exists("campaigns")} as "project",
      ${exists("campaigns", " and type = 'mission_trip'")} as "trip",
      ${exists("crm_form_responses")} as "replies",
      (select count(*) from community_posts where tenant_id = ${tenantId} and removed_at is null) > 1 as "secondPost"`)).rows;
    const open = (id: StepId) => { const { permission, feature } = stepNeeds[id]; return can(role, permission) && (!feature || !features || features.includes(feature)); };
    // Once done, always done: what is seen done is kept, so a record deleted later never unticks a step or brings a finished card back.
    const kept = new Set(row.seen ?? []), fresh = Object.keys(done!).filter((id) => done![id as StepId] && !kept.has(id));
    for (const id of kept) done![id as StepId] = true;
    if (fresh.length) await tx.update(ministryFirstSteps).set({ stepsDone: addSteps(ministryFirstSteps.stepsDone, fresh) }).where(eq(ministryFirstSteps.tenantId, tenantId));
    const card = (list: FirstSteps["list"], ids: StepId[]): FirstSteps | null => {
      const steps = ids.map((id) => ({ id, done: Boolean(done?.[id]), href: `/workspaces/${tenantId}/${stepPaths[id]}` }));
      return steps.every((step) => step.done) ? null : { goal: row.goal, list, steps };
    };
    // A started second list stays for the goal and type it was made for; after a change the first list is read again.
    const made = `${row.goal ?? "skipped"}|${row.audience ?? "none"}`;
    if (row.next?.for === made) return card("next", (row.next.steps as StepId[]).filter(open));
    const first = card("first", firstStepIds(row.goal, row.audience, open));
    if (first) return first;
    const next = nextStepIds(row.goal, row.audience, open, (id) => Boolean(done?.[id]));
    if (!next.length) return null;
    await tx.update(ministryFirstSteps).set({ nextSteps: { for: made, steps: next } }).where(eq(ministryFirstSteps.tenantId, tenantId));
    return card("next", next);
  });
}

const change = z.union([z.strictObject({ hidden: z.boolean() }), z.strictObject({ goal: z.enum(goalIds) })]);

/** Hiding or changing the goal, for the ministry as a whole; Settings brings a hidden card back. */
export async function changeFirstSteps(db: Database, userId: string, workspace: string, raw: unknown) {
  const next = change.parse(raw);
  return withTenant(db, userId, uuid.parse(workspace), "workspace:read", async (tx, tenantId, role) => {
    if (!manages(role)) throw new AccessError(403, message("Errors.thisViewIsNotAvailable"));
    await tx.update(ministryFirstSteps).set("goal" in next ? { goal: next.goal } : { hiddenAt: next.hidden ? new Date() : null }).where(eq(ministryFirstSteps.tenantId, tenantId));
    return next;
  });
}

/** What Settings offers: the goal (also when the card is finished or hidden) and bringing a hidden card back. Owners and admins only, as the card itself. */
export function firstStepsSettings(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuid.parse(workspace), "workspace:read", async (tx, tenantId, role) => {
    if (!manages(role)) throw new AccessError(403, message("Errors.thisViewIsNotAvailable"));
    const [row] = await tx.select({ hiddenAt: ministryFirstSteps.hiddenAt, goal: ministryFirstSteps.goal }).from(ministryFirstSteps).where(eq(ministryFirstSteps.tenantId, tenantId));
    return { hidden: Boolean(row?.hiddenAt), offered: Boolean(row), goal: row?.goal ?? null, goals: goalIds };
  });
}
