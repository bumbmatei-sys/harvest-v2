import { FILE_MIME_TYPES } from "../lib/files";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { appendFile } from "node:fs/promises";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { ServingChoices } from "../lib/serving-teams";
import type { Database, Transaction } from "../db/client";
import { departmentKeys } from "../lib/campaign-wizard";
import { users, volunteerInvitations, volunteerRoles, volunteerSlots, volunteerAssignments, workspaceMembers, campaigns } from "../db/schema";
import { message } from "../i18n/messages";
import { runtimeEnv } from "../lib/env";
import { SERVING_INVITATION_LIVE_DELIVERY } from "../lib/serving-delivery";
import { servingLink } from "../lib/site-address";
import { audit } from "./audit";
import { AccessError } from "./permissions";
import { chargeRateLimit } from "./request-rate-limit";
import { withTenant, withUser } from "./tenancy";
import { workerSettings } from "./worker-settings";

// Invite to serve (0294). Leaders (volunteers:manage) invite an address or a member to a team; the person sees it in the app under their own
// verified address and accepts there. Accepting opens only their own serving. Nothing is looked up when an invitation is made, so a leader's answer,
// timing and list are the same whether or not an account exists.
export type ServingMail = { to: string; url: string };
export type ServingSender = (mail: ServingMail) => Promise<void>;
/** Writes the link to a local file only when a test mailbox is configured and never in production. Nothing is sent anywhere. */
export const syntheticServingSink: ServingSender = async (mail) => {
  const mailbox = process.env.HARVEST_E2E_MAILBOX;
  if (!mailbox || runtimeEnv().NODE_ENV === "production" || SERVING_INVITATION_LIVE_DELIVERY) return;
  await appendFile(`${mailbox}.serving-invitations`, `${JSON.stringify(mail)}\n`, { mode: 0o600 });
};

const DAYS = 14, DAILY_PER_MINISTRY = 50, DAILY_PER_ADDRESS = 3, SENDS = 4, DAY_MS = 86_400_000;
// After an invitation was not accepted, the same one waits. Declined and expired read the same, so both wait, counted from the invitation's own
// last day: a date that says nothing about which it was, or when an answer came. It is never less than 30 days after a decline.
const WAIT_DAYS = 30;
/** The first day it may be sent again, so that "from" that day is true. */
const againFrom = (expiresAt: Date) => new Date((Math.floor((expiresAt.getTime() + WAIT_DAYS * DAY_MS) / DAY_MS) + 1) * DAY_MS);
/** An invitation whose last day is older than this is past its wait, whatever the time of day. */
const waited = () => new Date(Date.now() - (WAIT_DAYS + 1) * DAY_MS);
const uuid = z.uuid();
const inviteInput = z.strictObject({ roleId: uuid.optional(), /** A project's first team, made with the invitation: both or neither. */ newTeam: z.strictObject({ projectId: uuid, name: z.string().trim().min(1).max(120) }).optional(), email: z.string().trim().toLowerCase().pipe(z.email().max(254)).optional(),
  userId: z.string().min(1).max(128).optional(), /** A minister who accepted this ministry's inquiry. */ inquiryId: uuid.optional(), slotIds: z.array(uuid).max(20).default([]) })
  .refine((value) => [value.email, value.userId, value.inquiryId].filter((who) => who !== undefined).length === 1 && (value.roleId === undefined) !== (value.newTeam === undefined));
const changeInput = z.strictObject({ action: z.enum(["resend", "withdraw"]), id: uuid });
export const respondInput = z.strictObject({ id: uuid, action: z.enum(["accept", "decline", "block"]), adult: z.boolean().default(false) });
export const servingChangeInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("leave"), ministryId: uuid, roleId: uuid }),
  // The start the person was looking at: a yes to a day that has moved since is refused.
  z.strictObject({ action: z.literal("confirm"), ministryId: uuid, slotId: uuid, startsAt: z.iso.datetime({ offset: true }) }),
  z.strictObject({ action: z.enum(["decline", "withdraw"]), ministryId: uuid, slotId: uuid }),
  z.strictObject({ action: z.enum(["away", "available"]), ministryId: uuid, date: z.iso.date() }),
]);

const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const expiry = () => new Date(Date.now() + DAYS * DAY_MS);
const keySecret = () => workerSettings.getStore()?.authSecret ?? process.env.BETTER_AUTH_SECRET;
function addressKey(email: string) {
  const key = keySecret();
  if (!key) throw new Error("SERVING_INVITATION_CONFIGURATION_REQUIRED");
  return createHmac("sha256", key).update(`serving-invitation:${email}`).digest("hex");
}
const charge = (db: Database, prefix: string, key: string, max: number) => chargeRateLimit(db, prefix, key, max, DAY_MS, Date.now(), Math.random() < 0.02);

/** Account deletion: the keys that stand for this person's address and account go with it. */
export async function forgetServingKeys(tx: Transaction, userId: string, email: string) {
  // Without the secret no key was ever made here; deletion goes on and the daily clean-up covers the rest.
  if (!keySecret()) return;
  await tx.execute(sql`select public.serving_forget(array[${addressKey(email.toLowerCase())}, ${addressKey(`member:${userId}`)}])`);
}

/** Only a leader; anyone else gets the same neutral 404 the roster answers with. */
async function onlyLeader<T>(run: () => Promise<T>) {
  try { return await run(); } catch (error) {
    if (error instanceof AccessError && error.status === 403) throw missing();
    throw error;
  }
}
const leading = <T>(db: Database, actor: string, workspace: string, run: (tx: Transaction, tenantId: string) => Promise<T>) =>
  onlyLeader(() => withTenant(db, actor, uuid.parse(workspace), "volunteers:manage", (tx, tenantId) => run(tx, tenantId)));
/** A leader's write: their own account row first (deleting it waits), then the ministry's roster lock. */
const asLeader = <T>(db: Database, actor: string, workspace: string, run: (tx: Transaction, tenantId: string) => Promise<T>) =>
  leading(db, actor, workspace, async (tx, tenantId) => {
    await tx.execute(sql`select 1 from users where id = ${actor} for key share`);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('volunteer:' || ${tenantId}, 0))`);
    return run(tx, tenantId);
  });

/** "Don't invite me again": the invitation is kept and reads like any other, but no mail leaves. */
const blocked = async (tx: Transaction, tenantId: string, email: string) =>
  (await tx.execute<{ blocked: boolean }>(sql`select public.serving_mail_blocked(${tenantId}::uuid, ${email}) as blocked`)).rows[0].blocked;

/** Ended invitations keep no address, and the key that stands for one only while the wait lasts. */
async function expire(tx: Transaction, tenantId: string) {
  await tx.update(volunteerInvitations).set({ status: "expired", email: null, invitedMemberId: null })
    .where(and(eq(volunteerInvitations.tenantId, tenantId), eq(volunteerInvitations.status, "pending"), lte(volunteerInvitations.expiresAt, new Date())));
  await tx.update(volunteerInvitations).set({ repeatKey: null })
    .where(and(eq(volunteerInvitations.tenantId, tenantId), isNotNull(volunteerInvitations.repeatKey), lte(volunteerInvitations.expiresAt, waited())));
}

async function send(db: Database, mail: { email: string; token: string } | null, sender: ServingSender) {
  if (!mail) return;
  // After the commit, and only within the daily limit for this address across every ministry. Over it, the invitation still shows as pending.
  const limit = await charge(db, "serving-invitation-address:", addressKey(mail.email), DAILY_PER_ADDRESS);
  if (limit.limited) return;
  await Promise.resolve().then(() => sender({ to: mail.email, url: servingLink(mail.token) })).catch(() => undefined);
}

/** The team a project without one gets: its volunteers, under the name the leader chose. */
async function firstTeam(tx: Transaction, tenantId: string, actor: string, team: { projectId: string; name: string }) {
  const [project] = await tx.select({ id: campaigns.id }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, team.projectId), isNull(campaigns.archivedAt)));
  if (!project) throw missing();
  // An archived team is never picked: the live volunteers team is used, else a new one takes the first area the project has no team in (archived ones keep theirs).
  const roles = await tx.select({ id: volunteerRoles.id, department: volunteerRoles.department, archived: volunteerRoles.archived }).from(volunteerRoles)
    .where(and(eq(volunteerRoles.tenantId, tenantId), eq(volunteerRoles.campaignId, project.id)));
  const existing = roles.find((role) => role.department === "volunteers" && !role.archived);
  if (existing) return existing.id;
  const department = (["volunteers", ...departmentKeys] as const).find((key) => !roles.some((role) => role.department === key));
  if (!department) throw missing();
  const [made] = await tx.insert(volunteerRoles).values({ tenantId, campaignId: project.id, department, name: team.name }).returning({ id: volunteerRoles.id });
  await audit(tx, tenantId, actor, "volunteers.role", made.id);
  return made.id;
}

export async function inviteToServe(db: Database, actor: string, workspace: string, raw: unknown, sender: ServingSender = syntheticServingSink) {
  const token = randomBytes(32).toString("base64url");
  // The ministry's daily limit is counted before the write's transaction opens (it uses its own connection), and only for a leader.
  const ministry = await leading(db, actor, workspace, async (_tx, tenantId) => tenantId);
  const input = inviteInput.parse(raw);
  if (input.newTeam) await withTenant(db, actor, uuid.parse(workspace), "campaigns:write", async () => true);
  if ((await charge(db, "serving-invitation-ministry:", ministry, DAILY_PER_MINISTRY)).limited) throw new AccessError(429, message("Errors.servingInviteLimited"));
  const created = await asLeader(db, actor, workspace, async (tx, tenantId) => {
    const roleId = input.roleId ?? await firstTeam(tx, tenantId, actor, input.newTeam!);
    const [role] = await tx.select().from(volunteerRoles).where(and(eq(volunteerRoles.tenantId, tenantId), eq(volunteerRoles.id, roleId)));
    if (!role || role.archived) throw missing();
    // A team of an archived project takes no new people, as the screens already say.
    if (role.campaignId && !(await tx.select({ id: campaigns.id }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, role.campaignId), isNull(campaigns.archivedAt))))[0]) throw missing();
    let email = input.email, invitedMemberId = input.userId ?? null;
    if (input.inquiryId) {
      // By account, as a member picked from a list: the leader sees the name, never the address.
      const [minister] = (await tx.execute<{ account_id: string; address: string }>(sql`select * from public.inquiry_accepted_account(${tenantId}::uuid, ${input.inquiryId}::uuid)`)).rows;
      if (!minister) throw missing();
      email = minister.address;
      invitedMemberId = minister.account_id;
    }
    if (input.userId) {
      const [member] = await tx.select({ email: users.email }).from(workspaceMembers).innerJoin(users, eq(users.id, workspaceMembers.userId))
        .where(and(eq(workspaceMembers.tenantId, tenantId), eq(workspaceMembers.userId, input.userId)));
      if (!member) throw missing();
      email = member.email.toLowerCase();
    }
    const slotIds = [...new Set(input.slotIds)];
    if (slotIds.length) {
      const coming = await tx.select({ id: volunteerSlots.id }).from(volunteerSlots).where(and(eq(volunteerSlots.tenantId, tenantId),
        eq(volunteerSlots.roleId, role.id), inArray(volunteerSlots.id, slotIds), gt(volunteerSlots.startsAt, new Date()), isNull(volunteerSlots.cancelledAt),
        or(isNull(volunteerSlots.serviceId), sql`not public.service_gone(${volunteerSlots.tenantId}, ${volunteerSlots.serviceId})`)));
      if (coming.length !== slotIds.length) throw new AccessError(400, message("Errors.thisRecordChangedReloadAndTryAgain"));
    }
    await expire(tx, tenantId);
    const [open] = await tx.select().from(volunteerInvitations).where(and(eq(volunteerInvitations.tenantId, tenantId),
      eq(volunteerInvitations.roleId, role.id), eq(volunteerInvitations.email, email!), eq(volunteerInvitations.status, "pending"),
      // An address a leader typed and a member they picked stay two invitations, so neither answer reveals the other.
      invitedMemberId ? eq(volunteerInvitations.invitedMemberId, invitedMemberId) : isNull(volunteerInvitations.invitedMemberId)));
    // Kept apart like the open ones above, so a picked person's answer never shows through a typed address.
    const repeatKey = addressKey(invitedMemberId ? `member:${invitedMemberId}` : email!);
    if (!open) {
      const [before] = await tx.select({ expiresAt: volunteerInvitations.expiresAt }).from(volunteerInvitations).where(and(eq(volunteerInvitations.tenantId, tenantId),
        eq(volunteerInvitations.roleId, role.id), eq(volunteerInvitations.repeatKey, repeatKey), inArray(volunteerInvitations.status, ["declined", "expired"]),
        gt(volunteerInvitations.expiresAt, waited()))).orderBy(desc(volunteerInvitations.expiresAt)).limit(1);
      if (before && againFrom(before.expiresAt) > new Date()) throw new AccessError(409, message("Errors.inviteAgainLater"), { againFrom: againFrom(before.expiresAt).toISOString() });
    }
    const [row] = open
      ? await tx.update(volunteerInvitations).set({ tokenHash: hash(token), slotIds, expiresAt: expiry(), sendCount: Math.min(SENDS, open.sendCount + 1) })
          .where(and(eq(volunteerInvitations.tenantId, tenantId), eq(volunteerInvitations.id, open.id))).returning({ id: volunteerInvitations.id })
      : await tx.insert(volunteerInvitations).values({ tenantId, roleId: role.id, slotIds, email, tokenHash: hash(token), expiresAt: expiry(), createdBy: actor, sendCount: 1, invitedMemberId, repeatKey })
          .returning({ id: volunteerInvitations.id });
    await audit(tx, tenantId, actor, "volunteers.invite", row.id);
    return { id: row.id, mail: (open && open.sendCount >= SENDS) || await blocked(tx, tenantId, email!) ? null : { email: email!, token } };
  });
  await send(db, created.mail, sender);
  return { id: created.id };
}

/** Resend (a new link; the old one ends) or withdraw a pending invitation. */
export async function changeServingInvitation(db: Database, actor: string, workspace: string, raw: unknown, sender: ServingSender = syntheticServingSink) {
  const token = randomBytes(32).toString("base64url");
  const mail = await asLeader(db, actor, workspace, async (tx, tenantId) => {
    const { action, id } = changeInput.parse(raw);
    await expire(tx, tenantId);
    const where = and(eq(volunteerInvitations.tenantId, tenantId), eq(volunteerInvitations.id, id), eq(volunteerInvitations.status, "pending"));
    const [row] = await tx.select().from(volunteerInvitations).where(where);
    if (!row) throw missing();
    await audit(tx, tenantId, actor, `volunteers.invite.${action}`, id);
    if (action === "withdraw") {
      await tx.update(volunteerInvitations).set({ status: "revoked", email: null, invitedMemberId: null, respondedAt: new Date(), repeatKey: null }).where(where);
      return null;
    }
    if (row.sendCount >= SENDS) throw new AccessError(429, message("Errors.servingInviteLimited"));
    await tx.update(volunteerInvitations).set({ tokenHash: hash(token), expiresAt: expiry(), sendCount: row.sendCount + 1 }).where(where);
    return await blocked(tx, tenantId, row.email!) ? null : { email: row.email!, token };
  });
  await send(db, mail, sender);
  return { ok: true };
}

/** A team's invitations for its leaders. Declined, expired, withdrawn and a deleted account all read the same: not accepted, with no address. */
export function listServingInvitations(db: Database, actor: string, workspace: string, role: unknown) {
  return asLeader(db, actor, workspace, async (tx, tenantId) => {
    const roleId = uuid.parse(role);
    await expire(tx, tenantId);
    // One of the two is ever set: who accepted, or the member a leader picked.
    const rows = await tx.select({ row: volunteerInvitations, name: users.name, member: workspaceMembers.userId }).from(volunteerInvitations)
      .leftJoin(users, eq(users.id, sql`coalesce(${volunteerInvitations.acceptedBy}, ${volunteerInvitations.invitedMemberId})`))
      .leftJoin(workspaceMembers, and(eq(workspaceMembers.tenantId, volunteerInvitations.tenantId), eq(workspaceMembers.userId, volunteerInvitations.invitedMemberId)))
      .where(and(eq(volunteerInvitations.tenantId, tenantId), eq(volunteerInvitations.roleId, roleId)))
      .orderBy(desc(volunteerInvitations.createdAt), asc(volunteerInvitations.id)).limit(100);
    // A minister who has not accepted yet is named as on their minister profile: that is all the ministry has seen of them.
    const ministers = new Map((await tx.execute<{ account_id: string; display_name: string }>(sql`select * from public.inquiry_minister_names(${tenantId}::uuid)`)).rows
      .map((row) => [row.account_id, row.display_name]));
    const missed = rows.flatMap(({ row }) => row.status === "accepted" ? row.missedSlotIds : []);
    const coming = new Map(missed.length ? (await tx.select({ id: volunteerSlots.id, title: volunteerSlots.title, startsAt: volunteerSlots.startsAt }).from(volunteerSlots)
      .where(and(eq(volunteerSlots.tenantId, tenantId), inArray(volunteerSlots.id, missed), gt(volunteerSlots.startsAt, new Date()), isNull(volunteerSlots.cancelledAt)))).map((slot) => [slot.id, slot]) : []);
    // "Full" stops being said once the shift is called off or the person was put on it after all.
    const on = new Set(missed.length ? (await tx.select({ slotId: volunteerAssignments.slotId, userId: volunteerAssignments.userId }).from(volunteerAssignments)
      .where(and(eq(volunteerAssignments.tenantId, tenantId), inArray(volunteerAssignments.slotId, missed)))).map((item) => `${item.slotId} ${item.userId}`) : []);
    const still = (ids: string[], person: string | null) => ids.filter((id) => !on.has(`${id} ${person}`)).flatMap((id) => coming.get(id) ?? []).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
      .map((slot) => ({ title: slot.title, startsAt: slot.startsAt.toISOString() }));
    return rows.map(({ row, name, member }) => ({ id: row.id, createdAt: row.createdAt.toISOString(),
      ...(row.status === "pending" ? { state: "pending" as const, ...(row.invitedMemberId ? { name: ministers.get(row.invitedMemberId) ?? (member ? name : null) ?? "" } : { email: row.email }),
          expiresAt: row.expiresAt.toISOString(), canResend: row.sendCount < SENDS }
        : row.status === "accepted" ? { state: "accepted" as const, name: name ?? "", ...(still(row.missedSlotIds, row.acceptedBy).length ? { full: still(row.missedSlotIds, row.acceptedBy) } : {}) }
        : { state: "notAccepted" as const, ...(row.status !== "revoked" && againFrom(row.expiresAt) > new Date() ? { againFrom: againFrom(row.expiresAt).toISOString() } : {}) }) }));
  });
}

/** The teams a leader can invite someone to and every open project. A team whose project they may not read is left out. */
export function listServingTeams(db: Database, actor: string, workspace: string): Promise<ServingChoices> {
  return leading(db, actor, workspace, async (tx, tenantId) => {
    const projects = await tx.select({ id: campaigns.id, name: campaigns.name }).from(campaigns)
      .where(and(eq(campaigns.tenantId, tenantId), isNull(campaigns.archivedAt))).orderBy(asc(campaigns.name), asc(campaigns.id)).limit(500);
    const named = new Map(projects.map((project) => [project.id, project.name]));
    const teams = await tx.select({ roleId: volunteerRoles.id, name: volunteerRoles.name, projectId: volunteerRoles.campaignId }).from(volunteerRoles)
      .where(and(eq(volunteerRoles.tenantId, tenantId), eq(volunteerRoles.archived, false))).orderBy(asc(volunteerRoles.name), asc(volunteerRoles.id));
    return { projects, teams: teams.filter((row) => !row.projectId || named.has(row.projectId)).map((row) => ({ ...row, project: row.projectId ? named.get(row.projectId)! : null })) };
  });
}

export type ServingShift = { slotId: string; title: string; startsAt: string; endsAt: string };
export type ServingMine = {
  invitations: { id: string; ministryId: string; ministryName: string; timeZone: string; team: string; invitedBy: string; expiresAt: string; shifts: ServingShift[] }[];
  ministries: { ministryId: string; ministryName: string; timeZone: string; member: boolean; teams: { roleId: string; name: string }[];
    shifts: (ServingShift & { assignmentId: string; roleId: string; team: string; declineRequested: boolean; confirmed: boolean; timeChanged: boolean; newDate: boolean; serviceId: string | null; cancelled: boolean; cancelMessage: string | null; /** The person leads that team, so may remind the people on the shift. */ leads: boolean })[]; unavailable: string[] }[];
};

/** The signed-in person's own serving in every ministry, and the invitations waiting for their verified address. */
export function servingMine(db: Database, userId: string): Promise<ServingMine> {
  return withUser(db, userId, async (tx) => (await tx.execute<{ result: ServingMine }>(sql`select public.serving_mine() as result`)).rows[0].result);
}

export async function respondToServing(db: Database, userId: string, raw: unknown) {
  const { id, action, adult } = respondInput.parse(raw);
  const result = await withUser(db, userId, async (tx) => (await tx.execute<{ result: { outcome: string; tenantId?: string; roleId?: string; slotIds?: string[]; full?: ServingShift[]; open?: ServingShift[] } }>(
    sql`select public.serving_respond(${id}::uuid, ${action}, ${adult}) as result`)).rows[0].result);
  if (result.outcome === "adult") throw new AccessError(400, message("Errors.adultConfirmationRequired"), { reason: "adult" });
  if (result.outcome !== "ok") throw missing();
  return { ministryId: result.tenantId!, roleId: result.roleId ?? null, slotIds: result.slotIds ?? [], ...(result.full ? { full: result.full, open: result.open ?? [] } : {}) };
}

export async function changeOwnServing(db: Database, userId: string, raw: unknown) {
  const input = servingChangeInput.parse(raw);
  const target = "roleId" in input ? input.roleId : "slotId" in input ? input.slotId : null, date = "date" in input ? input.date : null;
  const outcome = await withUser(db, userId, async (tx) => (await tx.execute<{ result: { outcome: string } }>(
    input.action === "confirm" ? sql`select public.serving_confirm(${input.ministryId}::uuid, ${target}::uuid, ${input.startsAt}::timestamptz) as result`
      : sql`select public.serving_change(${input.ministryId}::uuid, ${input.action}, ${target}::uuid, ${date}::date) as result`)).rows[0].result.outcome);
  if (outcome === "moved") throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
  if (outcome !== "ok") throw missing();
  return { ok: true };
}

export type VolunteerService = { title: string; startsAt: string; arriveMinutes: number | null; timeZone: string;
  parts: { kind: "song" | "reading" | "message" | "prayer" | "other"; title: string; minutes: number; who: string; songKey: string | null; note: string; mine: boolean; /** Sheet music or slides shared with the team, read in Harvest. */ file: { name: string; mime: string; position: number; deleted?: boolean } | null }[];
  /** The reader's own coming shifts in this service, to answer here. */
  shifts: { slotId: string; startsAt: string; confirmed: boolean; timeChanged: boolean; newDate: boolean; declineRequested: boolean }[];
  /** Who else serves in it. */
  teams: { team: string; mine: boolean; names: string[]; count: number }[] };
/** One shared service, for someone on its team: everyone else gets the same neutral answer as for one that does not exist. */
export async function serviceForVolunteer(db: Database, userId: string, ministryId: string, serviceId: string): Promise<VolunteerService> {
  const found = await withUser(db, userId, async (tx) => (await tx.execute<{ result: VolunteerService | null }>(
    sql`select public.service_for_volunteer(${uuid.parse(ministryId)}::uuid, ${uuid.parse(serviceId)}::uuid) as result`)).rows[0].result);
  if (!found) throw missing();
  return found;
}

/** The bytes of a shared part's file, for someone on that service's team only; read in Harvest, never a named download. */
export async function openServiceFile(db: Database, userId: string, ministryId: string, serviceId: string, position: number,
  open: (key: string) => Promise<ReadableStream<Uint8Array> | null>) {
  const file = await withUser(db, userId, async (tx) => (await tx.execute<{ result: { key: string; mime: string; size: number } | null }>(
    sql`select public.service_file(${uuid.parse(ministryId)}::uuid, ${uuid.parse(serviceId)}::uuid, ${z.int().min(0).max(99).parse(position)}) as result`)).rows[0].result);
  const body = file && (FILE_MIME_TYPES as readonly string[]).includes(file.mime) ? await open(file.key) : null;
  if (!file || !body) throw missing();
  return new Response(body, { headers: { "Content-Type": file.mime, "Content-Length": String(file.size), "Content-Disposition": "inline",
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" } });
}

/** For the "Waiting" list: invitations still open, named as the team's own list names them. Leaders only. */
export function listPendingServing(db: Database, actor: string, workspace: string) {
  return leading(db, actor, workspace, async (tx, tenantId) => {
    const rows = await tx.select({ row: volunteerInvitations, team: volunteerRoles.name, name: users.name, member: workspaceMembers.userId }).from(volunteerInvitations)
      .innerJoin(volunteerRoles, and(eq(volunteerRoles.tenantId, volunteerInvitations.tenantId), eq(volunteerRoles.id, volunteerInvitations.roleId)))
      .leftJoin(users, eq(users.id, volunteerInvitations.invitedMemberId))
      .leftJoin(workspaceMembers, and(eq(workspaceMembers.tenantId, volunteerInvitations.tenantId), eq(workspaceMembers.userId, volunteerInvitations.invitedMemberId)))
      .where(and(eq(volunteerInvitations.tenantId, tenantId), eq(volunteerInvitations.status, "pending"), gt(volunteerInvitations.expiresAt, new Date()), eq(volunteerRoles.archived, false)))
      .orderBy(desc(volunteerInvitations.createdAt), asc(volunteerInvitations.id)).limit(200);
    const ministers = new Map((await tx.execute<{ account_id: string; display_name: string }>(sql`select * from public.inquiry_minister_names(${tenantId}::uuid)`)).rows
      .map((row) => [row.account_id, row.display_name]));
    return rows.map(({ row, team, name, member }) => ({ id: row.id, roleId: row.roleId, team, since: row.createdAt.toISOString(),
      name: row.invitedMemberId ? ministers.get(row.invitedMemberId) ?? (member ? name : null) ?? null : row.email }));
  });
}
