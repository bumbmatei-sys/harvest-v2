import { runtimeEnv } from "../lib/env";
import { checkCapacity, isSeatRole, requireFeature } from "./plans";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { users, workspaceInvitations, workspaceMemberAccess, workspaceMembers } from "../db/schema";
import { accessAreas, accessLevels, type AccessGrants } from "../lib/access-areas";
import { workspaceInvitationLink } from "../lib/site-address";
import { message } from "../i18n/messages";
import type { Locale } from "../i18n/locale";
import { deliverTeamInvitation } from "./team-invitation-email";
import { AccessError } from "./permissions";
import { withTenant, withUser } from "./tenancy";

/** Invitations are recorded, never delivered, until delivery is approved: a constant off switch like the Connect invitations. */
export const INVITATION_DELIVERY_LIVE = false as const;

const grantsSchema = z.partialRecord(z.enum(accessAreas), z.enum(accessLevels)).default({});
export const accessChangeSchema = z.object({ userId: z.string().min(1).max(200), role: z.enum(["owner", "admin", "member", "viewer", "collaborator", "guest"]), grants: grantsSchema, canManageAdmins: z.boolean().default(false) }).strict();
export const invitationSchema = z.object({ email: z.email().toLowerCase(), role: z.enum(["admin", "member", "viewer", "collaborator", "guest"]), grants: grantsSchema, canManageAdmins: z.boolean().default(false) }).strict();

type Outcome = { outcome: string; [key: string]: unknown };
function fail(outcome: string): never {
  if (outcome === "forbidden") throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
  if (outcome === "not_found") throw new AccessError(404, message("Errors.workspaceUnavailable"));
  if (outcome === "conflict") throw new AccessError(409, message("Errors.workspaceMustKeepOwner"));
  // One owned ministry per account (17 Dec 2026): the person being made owner already owns another ministry.
  if (outcome === "owned_elsewhere") throw new AccessError(409, message("Errors.oneOwnedMinistryPerAccount"));
  // The acceptance page tells an expired invitation from a closed one; neither reveals anything else about it.
  if (outcome === "expired" || outcome === "closed") throw new AccessError(409, message("Errors.checkTheSuppliedDetails"), { reason: outcome });
  throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
}
async function call(tx: Transaction, query: ReturnType<typeof sql>): Promise<Outcome> {
  const result = await tx.execute(query);
  const row = (result.rows as { r: Outcome }[])[0];
  return row.r;
}

/** Changes an existing member's role and areas. Owner/admin only; only an owner touches admin/owner; audited by the database function. */
export function changeMemberAccess(db: Database, actorId: string, workspace: string, data: unknown) {
  const input = accessChangeSchema.parse(data);
  return withTenant(db, actorId, workspace, "members:write", async (tx, tenantId) => {
    if (input.role === "collaborator") await requireFeature(tx, tenantId, "customRoles");
    const [previous] = await tx.select({ roleId: workspaceMembers.roleId }).from(workspaceMembers).where(and(eq(workspaceMembers.tenantId, tenantId), eq(workspaceMembers.userId, input.userId)));
    const out = await call(tx, sql`select public.workspace_access_change(${input.userId}, ${input.role}, ${JSON.stringify(input.grants)}::jsonb, ${input.canManageAdmins}::boolean) as r`);
    if (out.outcome !== "ok") fail(out.outcome);
    // A new owner or admin takes a seat. Checked after the change, in this transaction, so a full ministry rolls the change back.
    if (isSeatRole(input.role) && !isSeatRole(previous?.roleId)) await checkCapacity(tx, tenantId, "seats", 0);
    return { userId: input.userId, role: input.role, areas: out.areas as string };
  }, { changesOwnership: true });
}

/** Removes a member from the ministry (owner or admin; only an owner, or an admin who manages admins, removes an admin; an owner is never removed here). Audited by the database function. */
export function removeMember(db: Database, actorId: string, workspace: string, userId: unknown) {
  const target = z.string().min(1).max(200).parse(userId);
  return withTenant(db, actorId, workspace, "members:write", async (tx) => {
    const out = await call(tx, sql`select public.workspace_member_remove(${target}) as r`);
    if (out.outcome !== "ok") fail(out.outcome);
    return { userId: target };
  }, { changesOwnership: true });
}

/** The signed-in person leaves the ministry. The last owner cannot (the database refuses): they transfer ownership first. */
export function leaveMinistry(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, workspace, "workspace:read", async (tx) => {
    const out = await call(tx, sql`select public.workspace_member_leave() as r`);
    if (out.outcome !== "ok") fail(out.outcome);
    return { left: true as const };
  }, { changesOwnership: true, allowClosing: true });
}

const hashInvitationToken = (token: string) => createHash("sha256").update(token).digest("hex");

// The mail's facts are read in the same transaction as the invitation: who invites, to which ministry, and until when it really works.
async function invitationFacts(tx: Transaction, actorId: string, tenantId: string, invitationId: string) {
  const [row] = (await tx.execute<{ ministry: string; inviter: string | null; expires: string; now: string }>(sql`
    select w.name as ministry, u.name as inviter, i.expires_at as expires, now() as now from public.workspace_invitations i
      join public.workspaces w on w.tenant_id = i.tenant_id left join public.users u on u.id = ${actorId}
      where i.tenant_id = ${tenantId}::uuid and i.id = ${invitationId}::uuid`)).rows;
  return row && { ministry: row.ministry, inviter: row.inviter ?? "", days: Math.max(1, Math.round((Date.parse(row.expires) - Date.parse(row.now)) / 86_400_000)) };
}

/** Creates an invitation carrying the intended role and areas. Membership changes only on acceptance. */
export async function inviteMember(db: Database, actorId: string, workspace: string, data: unknown, locale: Locale = "en") {
  const input = invitationSchema.parse(data);
  const { facts, ...result } = await withTenant(db, actorId, workspace, "members:write", async (tx, tenantId) => {
    if (input.role === "collaborator") await requireFeature(tx, tenantId, "customRoles");
    const token = randomBytes(32).toString("base64url");
    const tokenHash = hashInvitationToken(token);
    const acceptUrl = workspaceInvitationLink(token);
    // Two invitations to one address at once are made one after the other: the later replaces the earlier, as when they are sent in turn.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`invitation:${tenantId}:${input.email}`}, 0))`);
    const out = await call(tx, sql`select public.workspace_invitation_create(${input.email}, ${input.role}, ${JSON.stringify(input.grants)}::jsonb, ${tokenHash}, ${input.canManageAdmins}::boolean) as r`);
    if (out.outcome !== "ok") fail(out.outcome);
    return { id: out.id as string, delivered: INVITATION_DELIVERY_LIVE, acceptUrl, facts: await invitationFacts(tx, actorId, tenantId, out.id as string) };
  });
  // After the invitation is kept: a mail that fails never undoes it, and the link can still be copied.
  if (facts) await deliverTeamInvitation({ ...facts, to: input.email, role: input.role, url: result.acceptUrl }, locale, INVITATION_DELIVERY_LIVE)
    .catch(() => console.error("team_invitation_email_failed"));
  return result;
}

/** Rotates the link for a pending invitation without extending its lifetime or changing its grant. */
export async function reissueInvitationLink(db: Database, actorId: string, workspace: string, invitationId: string) {
  const id = z.uuid().parse(invitationId);
  try {
    return await withTenant(db, actorId, workspace, "members:write", async (tx) => {
      const token = randomBytes(32).toString("base64url");
      const acceptUrl = workspaceInvitationLink(token);
      const out = await call(tx, sql`select public.workspace_invitation_reissue(${id}::uuid, ${hashInvitationToken(token)}) as r`);
      if (out.outcome !== "ok") fail(out.outcome);
      return { id, acceptUrl };
    });
  } catch (error) {
    if (error instanceof AccessError && error.status === 403) fail("not_found");
    throw error;
  }
}
export function revokeInvitation(db: Database, actorId: string, workspace: string, id: string) {
  const invitation = z.uuid().parse(id);
  return withTenant(db, actorId, workspace, "members:write", async (tx) => {
    const out = await call(tx, sql`select public.workspace_invitation_revoke(${invitation}::uuid) as r`);
    if (out.outcome !== "ok") fail(out.outcome);
    return { id: invitation };
  });
}
export function listInvitations(db: Database, actorId: string, workspace: string) {
  return withTenant(db, actorId, workspace, "members:write", (tx) => tx.select({ id: workspaceInvitations.id, email: workspaceInvitations.email, role: workspaceInvitations.role, canManageAdmins: workspaceInvitations.canManageAdmins, grants: workspaceInvitations.grants,
    status: workspaceInvitations.status, expiresAt: workspaceInvitations.expiresAt }).from(workspaceInvitations).where(eq(workspaceInvitations.tenantId, workspace)).orderBy(desc(workspaceInvitations.createdAt)));
}
export type InvitationPreview =
  | { state: "ready"; ministry: string; inviter: string; role: typeof workspaceInvitations.$inferSelect.role; grants: AccessGrants; email: string; expiresAt: string }
  | { state: "other"; email: string } | /** Used, withdrawn, declined, expired or unknown: one neutral answer. */ { state: "closed" };
/** "a•••@example.org": enough for the invited person to know their address, not enough to read it off a forwarded link. */
export const maskEmail = (email: string) => `${email.slice(0, 1)}•••${email.slice(email.lastIndexOf("@"))}`;
const tokenInput = z.string().min(16).max(200);
/** What the invitation page may say before anything is answered. A link that no longer works names no ministry. */
export function previewInvitation(db: Database, userId: string, token: unknown): Promise<InvitationPreview> {
  const tokenHash = hashInvitationToken(tokenInput.parse(token));
  return withUser(db, userId, async (tx) => {
    const out = (await tx.execute<{ r: InvitationPreview }>(sql`select public.workspace_invitation_preview(${tokenHash}) as r`)).rows[0].r;
    return out.state === "ready" || out.state === "other" ? { ...out, email: maskEmail(out.email) } : out;
  });
}
/** "No, thank you": the invited account closes its own invitation. */
export function declineInvitation(db: Database, userId: string, token: unknown) {
  const tokenHash = hashInvitationToken(tokenInput.parse(token));
  return withUser(db, userId, async (tx) => {
    const out = await call(tx, sql`select public.workspace_invitation_decline(${tokenHash}) as r`);
    if (out.outcome !== "ok") fail(out.outcome);
    return { declined: true as const };
  });
}

/** The signed-in account accepts an invitation made for its e-mail address. The token alone is not enough. */
export function acceptInvitation(db: Database, userId: string, token: unknown) {
  const tokenHash = hashInvitationToken(z.string().min(16).max(200).parse(token));
  return withUser(db, userId, async (tx) => {
    const out = await call(tx, sql`select public.workspace_invitation_accept(${tokenHash}) as r`);
    if (out.outcome !== "ok") fail(out.outcome);
    // An accepted owner or admin takes a seat. Checked in the acceptance transaction, so a full ministry refuses it and the invitation stays pending.
    if (isSeatRole(out.role as string)) {
      await tx.execute(sql`select set_config('app.tenant_id', ${out.tenantId as string}, true)`);
      await checkCapacity(tx, out.tenantId as string, "seats", 0);
    }
    return { tenantId: out.tenantId as string, role: out.role as string, joined: out.joined as boolean };
  });
}
/** Everyone in the account with their role and areas (owner/admin). */
export function listMemberAccess(db: Database, actorId: string, workspace: string) {
  return withTenant(db, actorId, workspace, "members:write", async (tx) => {
    const members = await tx.select({ userId: workspaceMembers.userId, role: workspaceMembers.roleId, canManageAdmins: workspaceMembers.canManageAdmins, name: users.name, email: users.email }).from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId)).where(eq(workspaceMembers.tenantId, workspace));
    const grants = await tx.select().from(workspaceMemberAccess).where(and(eq(workspaceMemberAccess.tenantId, workspace)));
    return members.map((m) => ({ ...m, grants: Object.fromEntries(grants.filter((g) => g.userId === m.userId).map((g) => [g.area, g.level])) as AccessGrants }));
  });
}

/**
 * Founder decision (25 Nov): people are added by invitation the invitee accepts. The only direct add left is a non-production test gate for browser
 * fixtures: it needs the test mailbox variable the e2e configuration sets, and is always off in production.
 */
export function directAddAllowed(): boolean { return runtimeEnv().NODE_ENV !== "production" && Boolean(process.env.HARVEST_E2E_MAILBOX); }
