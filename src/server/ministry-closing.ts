import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { auditLogs, ministryClosings, workspaceMembers, workspaces } from "../db/schema";
import { message } from "../i18n/messages";
import { uuidInput } from "../lib/contact-input";
import { CLOSING_DAYS, closingDaysLeft } from "../lib/closing-days";
import { releaseOfficeAccounts } from "./office-provider/release";
import type { OfficeRevoker } from "./account-deletion";
import { AccessError } from "./permissions";
import { checkCapacity, planEnforcementEnabled } from "./plans";
import { assertFreshSignIn } from "./platform/staff";
import { withTenant, withUser } from "./tenancy";

/** Closing and keeping a ministry need a sign-in within the last 15 minutes: the same rule as deleting an account. */
export const CLOSING_FRESH_SIGN_IN_MINUTES = 15;
/** The erase job is off. */
export { CLOSING_DAYS };

const closeInput = z.object({ name: z.string().max(200) }).strict();
type Outcome = "done" | "unchanged" | "not_owner" | "not_found" | "wrong_name";

async function set(db: Database, userId: string, workspace: string, name: string, close: boolean) {
  const outcome = await withTenant(db, userId, uuidInput.parse(workspace), "workspace:read", async (tx, tenantId) => {
    const result = (await tx.execute<{ v: Outcome }>(sql`select public.ministry_set_closing(${tenantId}::uuid, ${name}, ${close}) as v`)).rows[0]!.v;
    if (result === "done") await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: close ? "ministry.close" : "ministry.keep", targetId: tenantId, metadata: {} });
    return result;
  }, { allowClosing: true });
  if (outcome === "not_owner") throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
  if (outcome === "not_found") throw new AccessError(404, message("Errors.workspaceUnavailable"));
  if (outcome === "wrong_name") throw new AccessError(400, message("Errors.closeMinistryName"), { code: "NAME_MISMATCH" });
}

/** The day the ministry was closed, for a member's closing screen; null while it is open. */
export function ministryClosing(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "workspace:read", async (tx, tenantId) => {
    const [row] = await tx.select({ closedAt: ministryClosings.closedAt }).from(ministryClosings).where(sql`${ministryClosings.tenantId} = ${tenantId}`);
    return row ? { closedAt: row.closedAt.toISOString(), erasedAfter: new Date(row.closedAt.getTime() + CLOSING_DAYS * 86_400_000).toISOString() } : null;
  }, { allowClosing: true });
}

/**
 * Close the ministry: the owner, a fresh sign-in and the ministry's name. Public pages, joins and sends stop at once (database triggers and policies),
 * upcoming events are cancelled and the guests, owners and admins are told in the app, all in the closing transaction;
 * the Google and Microsoft accounts are let go there too and disconnected at the provider right after, or by the release job if this try fails.
 */
export async function closeMinistry(db: Database, userId: string, workspace: string, signedInAt: Date | string | null | undefined, raw: unknown, now = new Date(), office: OfficeRevoker = null) {
  assertFreshSignIn(signedInAt, now, CLOSING_FRESH_SIGN_IN_MINUTES);
  const input = closeInput.safeParse(raw);
  if (!input.success) throw new AccessError(400, message("Errors.closeMinistryName"), { code: "NAME_MISMATCH" });
  await set(db, userId, workspace, input.data.name, true);
  // A few at once, inside the owner's request; the release job takes the rest.
  if (office) await releaseOfficeAccounts(db, { ...office, now: () => now }, 3).catch(() => undefined);
}

/** Keep the ministry after all: the owner and a fresh sign-in. Pages come back; cancelled sends and events stay cancelled and accounts are linked again. */
export async function keepMinistry(db: Database, userId: string, workspace: string, signedInAt: Date | string | null | undefined, now = new Date()) {
  assertFreshSignIn(signedInAt, now, CLOSING_FRESH_SIGN_IN_MINUTES);
  await set(db, userId, workspace, "", false);
}

export type ClosingCancelledEvent = { id: string; title: string; startsAt: string; endsAt: string; timeZone: string };

/** The events closing cancelled that the owner can still put back; empty for anyone else. */
export function eventsCancelledByClosing(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "workspace:read", async (tx, tenantId) =>
    (await tx.execute<{ v: ClosingCancelledEvent[] }>(sql`select public.events_cancelled_by_closing(${tenantId}::uuid) as v`)).rows[0]!.v);
}

/** Put back one event that closing cancelled: the owner, after the undo. The people who answered are told once, in the app. */
export async function restoreEventAfterClosing(db: Database, userId: string, workspace: string, event: string) {
  const id = uuidInput.safeParse(event);
  if (!id.success) throw new AccessError(404, message("Errors.workspaceUnavailable"));
  const outcome = await withTenant(db, userId, uuidInput.parse(workspace), "workspace:read", async (tx, tenantId) => {
    const result = (await tx.execute<{ v: "done" | "not_owner" | "not_found" | "closing" | "past" }>(sql`select public.event_restore_after_closing(${tenantId}::uuid, ${id.data}::uuid) as v`)).rows[0]!.v;
    // Putting an event back publishes it, so it counts against the plan like any publish: it is counted by now, and a refusal undoes the change.
    if (result === "done" && planEnforcementEnabled()) await checkCapacity(tx, tenantId, "activeEvents", 0);
    if (result === "done") await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "events.restore_after_closing", targetId: id.data, metadata: {} });
    return result;
  });
  if (outcome === "not_owner") throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
  if (outcome === "not_found") throw new AccessError(404, message("Errors.eventNotPutBack"));
  if (outcome === "past") throw new AccessError(409, message("Errors.eventAlreadyEnded"));
  if (outcome === "closing") throw new AccessError(409, message("Errors.ministryClosing"), { code: "MINISTRY_CLOSING" });
}

/** What a person sees of a closing ministry: its name, their role and the two days. Null while it is open. */
export function closingScreen(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "workspace:read", async (tx, tenantId, role) => {
    const [row] = await tx.select({ name: workspaces.name, timeZone: workspaces.timeZone, closedAt: ministryClosings.closedAt }).from(ministryClosings)
      .innerJoin(workspaces, eq(workspaces.tenantId, ministryClosings.tenantId)).where(eq(ministryClosings.tenantId, tenantId));
    return row ? { tenantId, name: row.name, role, timeZone: row.timeZone, closedAt: row.closedAt.toISOString(), erasedAfter: new Date(row.closedAt.getTime() + CLOSING_DAYS * 86_400_000).toISOString() } : null;
  }, { allowClosing: true });
}

export type ClosedAccount = { type: "mail" | "calendar" | "files" | "social"; platform: string };

/**
 * The owner's view around closing: whether this sign-in is recent enough to close or keep, and, once the ministry is open again, the events
 * that can still be put back and the accounts the last closing let go.
 */
export function ownerClosingState(db: Database, userId: string, workspace: string, signedInAt: Date | string | null | undefined, now = new Date()) {
  let fresh = true;
  try { assertFreshSignIn(signedInAt, now, CLOSING_FRESH_SIGN_IN_MINUTES); } catch { fresh = false; }
  return withTenant(db, userId, uuidInput.parse(workspace), "workspace:read", async (tx, tenantId, role) => {
    if (role !== "owner") throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
    const events = (await tx.execute<{ v: ClosingCancelledEvent[] }>(sql`select public.events_cancelled_by_closing(${tenantId}::uuid) as v`)).rows[0]!.v;
    const [last] = await tx.select({ metadata: auditLogs.metadata }).from(auditLogs).where(and(eq(auditLogs.tenantId, tenantId), eq(auditLogs.action, "ministry.close_accounts"))).orderBy(sql`${auditLogs.createdAt} desc`).limit(1);
    return { fresh, events, accounts: ((last?.metadata as { accounts?: ClosedAccount[] } | undefined)?.accounts ?? []) };
  }, { allowClosing: true });
}

/** The ministries the person owns that are closing, and whether each has another owner. */
export async function ownedClosingMinistries(db: Database, userId: string) {
  const memberships = await withUser(db, userId, (tx) => tx.select().from(workspaceMembers).where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.roleId, "owner"))));
  const found = await Promise.all(memberships.map((membership) => withTenant(db, userId, membership.tenantId, "workspace:read", async (tx, tenantId) => {
    const [closing] = await tx.select({ closedAt: ministryClosings.closedAt, name: workspaces.name, timeZone: workspaces.timeZone }).from(ministryClosings)
      .innerJoin(workspaces, eq(workspaces.tenantId, ministryClosings.tenantId)).where(eq(ministryClosings.tenantId, tenantId));
    if (!closing) return undefined;
    const owners = await tx.select({ userId: workspaceMembers.userId }).from(workspaceMembers).where(and(eq(workspaceMembers.tenantId, tenantId), eq(workspaceMembers.roleId, "owner")));
    return { tenantId, soleOwner: owners.length === 1, ...closing };
  }, { allowClosing: true }).catch((error: unknown) => { if (error instanceof AccessError) return undefined; throw error; })));
  return found.filter((row) => row !== undefined).sort((a, b) => b.closedAt.getTime() - a.closedAt.getTime());
}

/** The closing ministries the switcher lists under the open ones: the owner's own, until the day they are erased. */
export async function closingForSwitcher(db: Database, userId: string, now = new Date()) {
  return (await ownedClosingMinistries(db, userId)).flatMap((ministry) => {
    const erasedAfter = new Date(ministry.closedAt.getTime() + CLOSING_DAYS * 86_400_000);
    return erasedAfter > now ? [{ tenantId: ministry.tenantId, name: ministry.name, daysLeft: closingDaysLeft(erasedAfter, ministry.timeZone, now) }] : [];
  });
}
