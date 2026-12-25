import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { message } from "../i18n/messages";
import { churchInquiryAction, churchInquiryInput, invitationAction, invitationInput, type ChurchInquiry, type MyInquiries, type SendOutcome, type SentInvitation } from "../lib/inquiries";
import { churchDirectoryListingEnabled } from "./church-directory";
import { ministerDirectoryEnabled } from "./minister-profile";
import { AccessError } from "./permissions";
import { withTenant, withUser } from "./tenancy";

// Contact and invitations between churches and people (0287). The database decides who is asking; nothing is emailed or pushed.
const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
const open = (enabled: boolean) => { if (!enabled) throw missing(); };
const uuid = (raw: string) => { const id = z.uuid().safeParse(raw); if (!id.success) throw missing(); return id.data; };
/** The database refuses an answer to something that had none for 30 days (0309). */
function hadNoAnswer(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown; cause?: unknown };
  return (e.code === "P0001" && typeof e.message === "string" && e.message.includes("inquiry expired")) || hadNoAnswer(e.cause);
}
const answering = <T>(run: Promise<T>) => run.catch((error: unknown) => { if (hadNoAnswer(error)) throw new AccessError(409, message("Inquiries.closed")); throw error; });
const value = async <T>(tx: Transaction, query: ReturnType<typeof sql>) => (await tx.execute<{ v: T }>(query)).rows[0].v;

function ministry<T>(db: Database, userId: string, rawTenant: string, run: (tx: Transaction, tenant: string) => Promise<T>) {
  // Which role may act is decided by the functions; membership is checked here as well.
  return withTenant(db, userId, uuid(rawTenant), "contacts:read", run);
}
function outcome(result: string): { outcome: SendOutcome } {
  if (result === "limited") throw new AccessError(429, message("Errors.communityWriteLimited"));
  if (result === "sent" || result === "pending" || result === "unavailable" || result === "wait") return { outcome: result };
  throw missing();
}

export async function inviteMinister(db: Database, userId: string, tenantId: string, ministerId: string, body: unknown) {
  open(ministerDirectoryEnabled());
  const id = uuid(ministerId), input = invitationInput.parse(body);
  return outcome(await ministry(db, userId, tenantId, (tx, tenant) => value<string>(tx, sql`select public.inquiry_invite(${tenant}::uuid, ${id}::uuid, ${JSON.stringify(input)}::jsonb) as v`)));
}

/** This ministry's invitations to one minister, newest first. */
export async function ministerInvitations(db: Database, userId: string, tenantId: string, ministerId: string) {
  open(ministerDirectoryEnabled());
  const id = uuid(ministerId);
  const rows = await ministry(db, userId, tenantId, (tx, tenant) => value<SentInvitation[] | null>(tx, sql`select public.inquiry_invitations(${tenant}::uuid) as v`));
  if (!rows) throw missing();
  return { items: rows.filter((row) => row.ministerId === id) };
}

export async function withdrawInvitation(db: Database, userId: string, tenantId: string, ministerId: string) {
  const sent = (await ministerInvitations(db, userId, tenantId, ministerId)).items.find((row) => row.status === "sent");
  if (!sent || !(await ministry(db, userId, tenantId, (tx, tenant) => value<boolean>(tx, sql`select public.inquiry_withdraw(${tenant}::uuid, ${sent.id}::uuid) as v`)))) throw missing();
  return { withdrawn: true };
}

export async function sendChurchInquiry(db: Database, userId: string, churchId: string, body: unknown) {
  open(churchDirectoryListingEnabled());
  const tenant = uuid(churchId), { purpose, message: text, shareEmail, visitOn } = churchInquiryInput.parse(body);
  return outcome(await withUser(db, userId, (tx) => value<string>(tx, sql`select public.inquiry_church_send(${tenant}::uuid, ${purpose}, ${text}, ${shareEmail}, ${visitOn}::date) as v`)));
}

export async function churchInquiries(db: Database, userId: string, tenantId: string) {
  open(churchDirectoryListingEnabled());
  const items = await ministry(db, userId, tenantId, (tx, tenant) => value<ChurchInquiry[] | null>(tx, sql`select public.inquiry_church_list(${tenant}::uuid) as v`));
  if (!items) throw missing();
  return { items };
}

/**
 * The menu's number of open requests, for the same owner or admin, and nothing but the number. A member or a ministry that receives none gets
 * `null`, the same answer for both: the menu asks on ministry pages, so "there is no list for you" is not an error. An outsider is refused as ever.
 */
export async function churchInquiryCount(db: Database, userId: string, tenantId: string) {
  open(churchDirectoryListingEnabled());
  return { open: await ministry(db, userId, tenantId, (tx, tenant) => value<number | null>(tx, sql`select public.inquiry_church_open_count(${tenant}::uuid) as v`)) };
}

export async function actOnChurchInquiry(db: Database, userId: string, tenantId: string, inquiryId: string, body: unknown) {
  open(churchDirectoryListingEnabled());
  const id = uuid(inquiryId), { action, reply } = churchInquiryAction.parse(body);
  const done = await answering(ministry(db, userId, tenantId, (tx, tenant) => value<boolean>(tx, action === "block"
    ? sql`select public.inquiry_church_block(${tenant}::uuid, ${id}::uuid) as v`
    : sql`select public.inquiry_church_answer(${tenant}::uuid, ${id}::uuid, ${action === "accept" ? "accepted" : "declined"}, ${reply}) as v`)));
  if (!done) throw missing();
  return { done };
}

/** The person's own side: invitations received, and what they asked churches. */
export async function myInquiries(db: Database, userId: string) {
  open(ministerDirectoryEnabled() || churchDirectoryListingEnabled());
  return withUser(db, userId, (tx) => value<MyInquiries>(tx, sql`select public.inquiry_mine() as v`));
}

export async function withdrawMyInquiry(db: Database, userId: string, inquiryId: string) {
  open(churchDirectoryListingEnabled());
  const id = uuid(inquiryId);
  if (!(await withUser(db, userId, (tx) => value<boolean>(tx, sql`select public.inquiry_mine_withdraw(${id}::uuid) as v`)))) throw missing();
  return { withdrawn: true };
}

export async function actOnInvitation(db: Database, userId: string, inquiryId: string, body: unknown) {
  open(ministerDirectoryEnabled());
  const id = uuid(inquiryId), { action, reply, reason } = invitationAction.parse(body);
  const done = await answering(withUser(db, userId, (tx) => value<boolean>(tx, sql`select public.inquiry_mine_act(${id}::uuid, ${action}, ${reply}, ${reason ?? null}) as v`)));
  if (!done) throw missing();
  return { done };
}
