import { message } from "../i18n/messages";
import { mayStartMinistry } from "./signup-switch";
import { checkCapacity, isSeatRole } from "./plans";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { and, eq, isNotNull, ne, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { auditLogs, crmTasks, discoverControls, discoverListings, ministryProfileFields, ministryProfiles, users, workspaceMembers, workspaces, ministryFirstSteps, onboardingResume, planWishes } from "../db/schema";
import { syncListing } from "./communities";
import { refreshDiscoverListing } from "./discover/refresh";
import { isMinistryClosing, withTenant, withUser } from "./tenancy";
import { AccessError, type Role } from "./permissions";
import { z } from "zod";
import { ministryLogoHref } from "../lib/ministry-switcher";
import { lockSetup } from "./onboarding-resume";
import type { WishInterval, WishPlan } from "../lib/onboarding-store";
import { BRAND_THEMES } from "../lib/theme-registry";
import { audiences, type Audience } from "../lib/audience";
import { isValidTimeZone, timeZoneOrDefault, zonedEndOfDay, zonedIsoDate } from "../lib/time-zone";

/**
 * The ministry row and the person's role token. Within one page render (root layout, ministry layout and page) React's request cache shares
 * one lookup for the same database handle, person and ministry (Phase 8 speed); route handlers and jobs are outside that cache and read it each
 * call. The data each section shows is still read in its own access-checked transaction.
 */
export const getWorkspace = cache(function getWorkspace(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, z.uuid().parse(workspace), "workspace:read", async (tx, tenantId, _role, access) => {
    const role = access;
    const [row] = await tx.select().from(workspaces).where(eq(workspaces.tenantId, tenantId));
    if (!row) throw new AccessError(404, message("Errors.workspaceUnavailable"));
    return { ...row, role };
  });
});
export function updateWorkspaceTheme(db: Database, userId: string, workspace: string, data: unknown) {
  const { brandTheme } = z.object({ brandTheme: z.enum(BRAND_THEMES) }).strict().parse(data);
  return withTenant(db, userId, z.uuid().parse(workspace), "settings:write", async (tx, tenantId) => {
    const [row] = await tx.update(workspaces).set({ brandTheme }).where(eq(workspaces.tenantId, tenantId)).returning();
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "workspace.appearance_update", targetId: tenantId, metadata: { brandTheme } });
    return row;
  });
}

/** Keeps existing Discover control and listing projections in step when the ministry name or audience changes. */
async function refreshWorkspaceDiscover(tx: Transaction, tenantId: string) {
  const controls = await tx.select({ resourceType: discoverControls.resourceType, resourceId: discoverControls.resourceId })
    .from(discoverControls).where(eq(discoverControls.tenantId, tenantId));
  const listings = await tx.select({ resourceType: discoverListings.resourceType, resourceId: discoverListings.resourceId })
    .from(discoverListings).where(eq(discoverListings.tenantId, tenantId));
  const seen = new Set<string>();
  for (const row of [...controls, ...listings]) {
    const key = `${row.resourceType}:${row.resourceId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (row.resourceType === "community") await syncListing(tx, tenantId, row.resourceId);
    else if (row.resourceType === "course" || row.resourceType === "product") await refreshDiscoverListing(tx, tenantId, row.resourceType, row.resourceId);
  }
}

/** Creates a ministry (internally a workspace). `audience` is required by the HTTP route; null means unspecified. */
export async function updateWorkspaceAudience(db: Database, userId: string, workspace: string, data: unknown) {
  const { audience } = z.object({ audience: z.enum(audiences) }).strict().parse(data);
  return withTenant(db, userId, z.uuid().parse(workspace), "settings:write", async (tx, tenantId) => {
    const [previous] = await tx.select({ audience: workspaces.audience }).from(workspaces).where(eq(workspaces.tenantId, tenantId)).for("update");
    const [row] = await tx.update(workspaces).set({ audience }).where(eq(workspaces.tenantId, tenantId)).returning();
    if (previous?.audience !== audience) await refreshWorkspaceDiscover(tx, tenantId);
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "workspace.audience_update", targetId: tenantId, metadata: { audience, ...(previous?.audience ? { previousAudience: previous.audience } : {}) } });
    return row;
  });
}

/** Owners and admins rename the ministry. `workspaces.name` is canonical; an existing public-profile name follows it, keeping its visibility, only while the two were the same: one chosen on the profile stays. */
export async function updateWorkspaceName(db: Database, userId: string, workspace: string, data: unknown) {
  // `keepPublicName`: the screen saw a different public name when it opened. It saves while the person types, so a half-typed name may equal the
  // chosen one for one save; that must not make the next save take it along.
  const { name, keepPublicName } = z.object({ name: z.string().trim().min(1).max(120), keepPublicName: z.boolean().optional() }).strict().parse(data);
  return withTenant(db, userId, z.uuid().parse(workspace), "settings:write", async (tx, tenantId) => {
    const [previous] = await tx.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.tenantId, tenantId)).for("update");
    const [row] = await tx.update(workspaces).set({ name }).where(eq(workspaces.tenantId, tenantId)).returning();
    // Only a page name that was the ministry's own and really changes: nothing is refused over a rename to the name the page already shows.
    const [named] = !keepPublicName && previous && previous.name !== name ? await tx.update(ministryProfileFields).set({ value: name })
      .where(and(eq(ministryProfileFields.tenantId, tenantId), eq(ministryProfileFields.field, "name"), sql`${ministryProfileFields.value} = to_jsonb(${previous.name}::text)`))
      .returning({ field: ministryProfileFields.field }) : [];
    // The page editor sends every field with the version it read: one opened before the rename is refused, not let put the old name back.
    // The screen that renamed is told the version before and after, so its own next save is not the one refused.
    const [moved] = named ? await tx.update(ministryProfiles).set({ version: sql`${ministryProfiles.version} + 1` })
      .where(eq(ministryProfiles.tenantId, tenantId)).returning({ version: ministryProfiles.version }) : [];
    if (previous?.name !== name) await refreshWorkspaceDiscover(tx, tenantId);
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "workspace.rename", targetId: tenantId, metadata: { name, ...(previous ? { previousName: previous.name } : {}) } });
    return { name: row.name, ...(moved ? { profileVersion: { before: moved.version - 1, after: moved.version } } : {}) };
  });
}

/**
 * Campaign board and milestone dates are whole days, stored as their last minute in the ministry's zone. When the zone changes they keep their day:
 * each moves to the end of that day in the new zone. Timed tasks keep their instant.
 */
async function moveWholeDayDates(tx: Transaction, tenantId: string, from: string, to: string) {
  if (from === to) return;
  const rows = await tx.select({ id: crmTasks.id, dueAt: crmTasks.dueAt }).from(crmTasks).where(and(eq(crmTasks.tenantId, tenantId), isNotNull(crmTasks.campaignId), isNotNull(crmTasks.dueAt)));
  for (const { id, dueAt } of rows) {
    const day = zonedIsoDate(dueAt!, from);
    if (zonedEndOfDay(day, from).getTime() !== dueAt!.getTime()) continue;
    await tx.update(crmTasks).set({ dueAt: zonedEndOfDay(day, to) }).where(and(eq(crmTasks.tenantId, tenantId), eq(crmTasks.id, id)));
  }
}

/** Owners and admins set the ministry's time zone (an IANA name): CRM report periods and labels follow it. */
export async function updateWorkspaceTimeZone(db: Database, userId: string, workspace: string, data: unknown) {
  const { timeZone } = z.object({ timeZone: z.string().refine(isValidTimeZone, message("Errors.checkTheSuppliedDetails")) }).strict().parse(data);
  return withTenant(db, userId, z.uuid().parse(workspace), "settings:write", async (tx, tenantId) => {
    const [previous] = await tx.select({ timeZone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, tenantId)).for("update");
    const [row] = await tx.update(workspaces).set({ timeZone }).where(eq(workspaces.tenantId, tenantId)).returning();
    await moveWholeDayDates(tx, tenantId, timeZoneOrDefault(previous?.timeZone), timeZone);
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "workspace.time_zone_update", targetId: tenantId, metadata: { timeZone, ...(previous ? { previousTimeZone: previous.timeZone } : {}) } });
    return row;
  });
}

/** Owners and admins show or hide Organizations and Pipelines. Only menus change: records and their links stay as they are. */
/** The people features as they are stored now, for the switches that changed them (read with the same right as changing them). */
export async function workspacePeopleFeatures(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, z.uuid().parse(workspace), "members:write", async (tx, tenantId) => {
    const [row] = await tx.select({ organizations: workspaces.peopleOrganizations, pipelines: workspaces.peoplePipelines }).from(workspaces).where(eq(workspaces.tenantId, tenantId));
    return row;
  });
}

export async function updateWorkspacePeopleFeatures(db: Database, userId: string, workspace: string, data: unknown) {
  const change = z.object({ organizations: z.boolean().optional(), pipelines: z.boolean().optional() }).strict()
    .refine((value) => value.organizations !== undefined || value.pipelines !== undefined, message("Errors.checkTheSuppliedDetails")).parse(data);
  // Owners and admins only: `members:write` is never granted to a collaborator, unlike `settings:write`.
  return withTenant(db, userId, z.uuid().parse(workspace), "members:write", async (tx, tenantId) => {
    const [row] = await tx.update(workspaces).set({ ...(change.organizations === undefined ? {} : { peopleOrganizations: change.organizations }), ...(change.pipelines === undefined ? {} : { peoplePipelines: change.pipelines }) })
      .where(eq(workspaces.tenantId, tenantId)).returning();
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "workspace.people_features_update", targetId: tenantId, metadata: Object.fromEntries(Object.entries(change).filter(([, on]) => on !== undefined).map(([name, on]) => [name, on ? "on" : "off"])) });
    return { organizations: row.peopleOrganizations, pipelines: row.peoplePipelines };
  });
}

/**
 * One owned ministry per account (founder decision, 17 Dec 2026). Refuses when the person already owns one, except `exceptTenant`.
 * A transaction-scoped advisory lock on the person serializes two requests that would each pass the check. Only the person's own memberships
 * are readable here (row-level security), so this checks the signed-in account, which is the only one whose ownership a request can see.
 * Accounts grandfathered with several owned ministries keep them: this only stops a new one.
 */
export async function refuseSecondOwnedMinistry(tx: Transaction, userId: string, refusal: string, exceptTenant?: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
  const owned = await tx.select({ tenantId: workspaceMembers.tenantId }).from(workspaceMembers).where(and(
    eq(workspaceMembers.userId, userId), eq(workspaceMembers.roleId, "owner"), exceptTenant ? ne(workspaceMembers.tenantId, exceptTenant) : undefined,
  )).limit(1);
  if (owned.length) throw new AccessError(409, refusal);
}

/** `timeZone` is the creator's browser zone sent by the client; anything that is not a valid IANA name becomes UTC. */
export async function createWorkspace(db: Database, userId: string, name: string, audience: Audience | null = null, timeZone?: unknown,
  /** Given by the app's own create route (0348): the ministry gets its "First steps"; `setup` is the first-run onboarding, which answers with the ministry just made instead of a second one. */
  start?: { goal: "connect" | "events" | "giving" | "community" | null; setup?: boolean; wish?: WishPlan; wishInterval?: WishInterval }) {
  const chosen = z.enum(audiences).nullable().parse(audience);
  const result = await withUser(db, userId, async (tx) => {
    // Locked first, so two "create" requests (and a late save of the unfinished answers) run one after the other.
    if (start) await lockSetup(tx, userId);
    try { await refuseSecondOwnedMinistry(tx, userId, message("Errors.oneOwnedMinistryPerAccount")); }
    catch (refusal) {
      if (!start?.setup || !(refusal instanceof AccessError)) throw refusal;
      const [member] = await tx.select({ tenantId: workspaceMembers.tenantId }).from(workspaceMembers).where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.roleId, "owner"))).limit(1);
      return { made: null, existing: member!.tenantId, refusal };
    }
    if (!(await mayStartMinistry(tx))) throw new AccessError(403, message("Errors.newMinistriesAreByInvitationForNow"));
    const tenantId = randomUUID();
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    const [workspace] = await tx.insert(workspaces).values({ tenantId, name, audience: chosen, timeZone: timeZoneOrDefault(timeZone), createdBy: userId,
      // Organizations starts off; Pipelines starts off for churches only (a ministry without a type has it on). Staging and test ministries
      // start with every People feature on (HARVEST_PEOPLE_FEATURES, refused in the production config).
      peopleOrganizations: process.env.HARVEST_PEOPLE_FEATURES === "all", peoplePipelines: process.env.HARVEST_PEOPLE_FEATURES === "all" || chosen !== "church" }).returning();
    await tx.execute(sql`insert into workspace_members (tenant_id, user_id, role_id) values (${tenantId}::uuid, ${userId}, 'owner')`);
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "workspace.create", targetId: tenantId });
    if (start) {
      await tx.insert(ministryFirstSteps).values({ tenantId, goal: start.goal });
      // "Tell me when it opens", tapped before the ministry existed. Nothing is charged and nothing is sent.
      if (start.wish) await tx.insert(planWishes).values({ tenantId, plan: start.wish, billingInterval: start.wishInterval, createdBy: userId });
      await tx.delete(onboardingResume).where(eq(onboardingResume.userId, userId));
    }
    return { made: workspace!, existing: null, refusal: null };
  });
  if (result.made) return result.made;
  // The first run asked twice (or lost the answer): only the ministry this very run asked for is answered with, never another one.
  const made = await withTenant(db, userId, result.existing, "workspace:read", async (tx, tenantId) =>
    (await tx.select().from(workspaces).where(eq(workspaces.tenantId, tenantId)))[0]);
  if (made?.name !== name) throw result.refusal;
  await withUser(db, userId, (tx) => tx.delete(onboardingResume).where(eq(onboardingResume.userId, userId)));
  return made;
}
/** The person's ministries for the switcher. Shared within one page render like getWorkspace. */
export const listWorkspaces = cache(async function listWorkspaces(db: Database, userId: string) {
  // Oldest membership first, always: without an order the database hands the rows back as they happen to lie, so the list could change between pages.
  const memberships = await withUser(db, userId, (tx) => tx.select().from(workspaceMembers).where(eq(workspaceMembers.userId, userId))
    .orderBy(workspaceMembers.createdAt, workspaceMembers.tenantId));
  // A closing ministry is left out: none of its screens opens.
  // `access` is the role with a collaborator's areas (as getWorkspace's role): the menus are drawn from it, `role` stays the plain stored role.
  const listed = await Promise.all(memberships.map((m) => withTenant(db, userId, m.tenantId, "workspace:read", async (tx, tenantId, _role, access) => {
    const [workspace] = await tx.select().from(workspaces).where(eq(workspaces.tenantId, tenantId));
    // Explicit tenant filter, backed by row-level security on the tenant context set above.
    const [members] = await tx.select({ count: sql<number>`count(*)::int` }).from(workspaceMembers).where(eq(workspaceMembers.tenantId, tenantId));
    // The ministry's own picture, so every switcher and header shows it; a role that may not read the profile gets no row, and initials.
    const [logo] = await tx.select({ value: ministryProfileFields.value }).from(ministryProfileFields).where(and(eq(ministryProfileFields.tenantId, tenantId), eq(ministryProfileFields.field, "logo")));
    return { ...workspace, role: m.roleId, access, memberCount: members?.count ?? 0, ...(typeof logo?.value === "string" ? { logoUrl: ministryLogoHref(tenantId, logo.value) } : {}) };
  }).catch((error: unknown) => { if (isMinistryClosing(error)) return undefined; throw error; })));
  return listed.filter((row) => row !== undefined);
});
/** Seed/test helper that adds or re-roles a signed-up person directly. No route uses it to add people (invitations are accepted by the invitee, see access.ts). */
export function putMember(db: Database, actorId: string, workspaceHint: string, email: string, roleId: Exclude<Role, "collaborator" | "guest">) {
  return withTenant(db, actorId, workspaceHint, "members:write", async (tx, tenantId, actorRole) => {
    // Serialize role changes to preserve at least one owner, including concurrent requests.
    await tx.execute(sql`select tenant_id from workspaces where tenant_id = ${tenantId} for update`);
    const [target] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (!target) throw new AccessError(404, message("Errors.askThisPersonToSignInBeforeAdding"));
    const [previous] = await tx.select({ roleId: workspaceMembers.roleId }).from(workspaceMembers).where(and(eq(workspaceMembers.tenantId, tenantId), eq(workspaceMembers.userId, target.id)));
    // The flag is read only when an admin acts on admins (so fixtures on a database that predates it keep working).
    const touchesAdmin = roleId === "admin" || previous?.roleId === "admin";
    const actor = actorRole === "admin" && touchesAdmin ? (await tx.select({ flag: workspaceMembers.canManageAdmins }).from(workspaceMembers).where(and(eq(workspaceMembers.tenantId, tenantId), eq(workspaceMembers.userId, actorId))))[0] : undefined;
    const managesAdmins = actorRole === "owner" || Boolean(actor?.flag);
    if ((actorRole !== "owner" && (roleId === "owner" || previous?.roleId === "owner")) || (!managesAdmins && (roleId === "admin" || previous?.roleId === "admin"))) throw new AccessError(403, message("Errors.onlyOwnersCanChangeOwnership"));
    if (previous?.roleId === "owner" && roleId !== "owner") {
      const owners = await tx.select().from(workspaceMembers).where(and(eq(workspaceMembers.tenantId, tenantId), eq(workspaceMembers.roleId, "owner")));
      if (owners.length <= 1) throw new AccessError(409, message("Errors.workspaceMustKeepOwner"));
    }
    // Raw insert: fixtures also run on databases that predate can_manage_admins, and a Drizzle insert would name that column.
    await tx.execute(sql`insert into workspace_members (tenant_id, user_id, role_id) values (${tenantId}::uuid, ${target.id}, ${roleId}) on conflict (tenant_id, user_id) do update set role_id = excluded.role_id`);
    if (isSeatRole(roleId) && !isSeatRole(previous?.roleId)) await checkCapacity(tx, tenantId, "seats", 0);
    if (previous?.roleId === "admin" && roleId !== "admin") await tx.update(workspaceMembers).set({ canManageAdmins: false }).where(and(eq(workspaceMembers.tenantId, tenantId), eq(workspaceMembers.userId, target.id)));
    await tx.insert(auditLogs).values({ tenantId, actorId, action: previous ? "member.role_change" : "member.add", targetId: target.id, metadata: { role: roleId, ...(previous ? { previousRole: previous.roleId } : {}) } });
    return { userId: target.id, roleId };
  }, { changesOwnership: true });
}
