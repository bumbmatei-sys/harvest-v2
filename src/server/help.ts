import "server-only";
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { helpIssueVotes, helpMessages, helpNews, helpNotices, helpPictures, helpReports } from "../db/schema";
import { message } from "../i18n/messages";
import { helpLimits, messageInput, reportInput, type HelpKind, type HelpNews, type HelpReport, type HelpReportRow, type HelpState, type KnownIssue } from "../lib/help";
import { parsePlainWebp } from "../lib/webp";
import { hasHiddenData } from "../lib/public-picture";
import { pictureKind } from "../lib/picture-kind";
import { AccessError } from "./permissions";
import { screensOpen } from "./staging-screens";
import { withUser } from "./tenancy";

// Help, the person's side (0421). Every query runs as the person; row security gives them their own rows only.

/** Reports stay off for real people until the collection gate says yes (docs/decisions/hc-02-activation-gates.md). */
export const helpEnabled = screensOpen;
export function requireHelp() { if (!helpEnabled()) throw new AccessError(404, message("Errors.thisViewIsNotAvailable")); }

const uuid = z.uuid();
const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
/** The database counts the limits; its refusal is told plainly. */
function limited(error: unknown): never {
  for (let e = error as { message?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) if (e.message?.includes("help_limit")) throw new AccessError(429, message("Errors.helpLimit"));
  throw error;
}
async function person<T>(db: Database, user: string, run: (tx: Transaction) => Promise<T>) {
  requireHelp();
  return withUser(db, user, run).catch(limited);
}
async function own(tx: Transaction, id: string) {
  const [row] = await tx.select().from(helpReports).where(eq(helpReports.id, uuid.parse(id)));
  if (!row) throw missing();
  return row;
}

/** Sends a report. Sending the same one twice answers the first. */
export async function sendReport(db: Database, user: string, raw: unknown): Promise<{ id: string }> {
  const input = reportInput.parse(raw);
  return person(db, user, async (tx) => {
    // Plain SQL: the app may write these columns only, and the ORM would name them all.
    const made = (await tx.execute<{ id: string }>(sql`insert into help_reports(user_id, client_key, kind, body, weight, topic, details)
      values (${user}, ${input.clientKey}, ${input.kind}, ${input.text}, ${input.kind === "problem" ? input.weight ?? null : null}, ${input.kind === "idea" ? input.topic ?? null : null}, ${input.details ? JSON.stringify(input.details) : null}::jsonb) on conflict (user_id, client_key) do nothing returning id`)).rows[0];
    if (made) return made;
    const [first] = await tx.select({ id: helpReports.id }).from(helpReports).where(and(eq(helpReports.userId, user), eq(helpReports.clientKey, input.clientKey)));
    if (!first) throw missing();
    return first;
  });
}

export async function myReports(db: Database, user: string): Promise<HelpReportRow[]> {
  return person(db, user, async (tx) => {
    const rows = await tx.select().from(helpReports).orderBy(desc(helpReports.lastMessageAt), desc(helpReports.id)).limit(100);
    const unread = new Set((await tx.select({ id: helpNotices.reportId }).from(helpNotices).where(isNull(helpNotices.readAt))).map((row) => row.id));
    return rows.map((row) => ({ id: row.id, kind: row.kind as HelpKind, state: row.state as HelpState, start: row.body.slice(0, 140), createdAt: row.createdAt.toISOString(), lastMessageAt: row.lastMessageAt.toISOString(), unread: unread.has(row.id) }));
  });
}

/** One report with its answers; opening it reads its notices. */
export async function myReport(db: Database, user: string, id: string): Promise<HelpReport> {
  return person(db, user, async (tx) => {
    const report = await own(tx, id);
    const messages = await tx.select().from(helpMessages).where(eq(helpMessages.reportId, report.id)).orderBy(asc(helpMessages.createdAt), asc(helpMessages.id));
    const pictures = await tx.select({ id: helpPictures.id, removedAt: helpPictures.removedAt }).from(helpPictures).where(eq(helpPictures.reportId, report.id)).orderBy(asc(helpPictures.createdAt), asc(helpPictures.id));
    await tx.update(helpNotices).set({ readAt: sql`now()` }).where(and(eq(helpNotices.reportId, report.id), isNull(helpNotices.readAt)));
    return { id: report.id, kind: report.kind as HelpKind, state: report.state as HelpState, text: report.body, createdAt: report.createdAt.toISOString(),
      messages: messages.map((m) => ({ id: m.id, fromHarvest: m.fromStaff, text: m.body, createdAt: m.createdAt.toISOString(), removed: m.removedAt !== null })),
      pictures: pictures.map((p) => ({ id: p.id, removed: p.removedAt !== null })) };
  });
}

export async function replyToReport(db: Database, user: string, id: string, raw: unknown) {
  const input = messageInput.parse(raw);
  await person(db, user, async (tx) => {
    const report = await own(tx, id);
    // No RETURNING: the columns the app may write are fewer than the ones it reads.
    await tx.execute(sql`insert into help_messages(report_id, author_id, body) values (${report.id}, ${user}, ${input.text})`);
  });
  return myReport(db, user, id);
}

/** A picture the person chose: a plain WebP made on their device (no place, no camera notes), parsed here before it is stored. */
/** A plain WebP, or a JPEG or PNG that carries no place, time or camera note; no larger than the device makes them. */
function acceptable(bytes: Uint8Array) {
  if (parsePlainWebp(bytes, { edge: helpLimits.pictureEdge, bytes: helpLimits.pictureBytes })) return true;
  const kind = bytes.length <= helpLimits.pictureBytes ? pictureKind(bytes) : null;
  return kind !== null && kind.mime !== "image/webp" && kind.width >= 1 && kind.height >= 1 && kind.width <= helpLimits.pictureEdge && kind.height <= helpLimits.pictureEdge && !hasHiddenData(bytes);
}
export async function addPicture(db: Database, user: string, id: string, bytes: Uint8Array) {
  if (!acceptable(bytes)) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  await person(db, user, async (tx) => {
    const report = await own(tx, id);
    await tx.execute(sql`insert into help_pictures(report_id, bytes) values (${report.id}, ${Buffer.from(bytes)})`);
  });
  return { added: true };
}

export async function myPicture(db: Database, user: string, id: string): Promise<Buffer> {
  const row = await person(db, user, async (tx) => (await tx.execute<{ bytes: Buffer | null }>(sql`select public.help_own_picture(${uuid.parse(id)}::uuid) as bytes`)).rows[0]);
  if (!row?.bytes) throw missing();
  return row.bytes;
}

export async function knownIssues(db: Database, user: string): Promise<KnownIssue[]> {
  return person(db, user, async (tx) => (await tx.execute<{ v: KnownIssue[] }>(sql`select public.help_known_issues() as v`)).rows[0].v);
}

/** "This happens to me too": once per person, and it can be taken back. */
export async function meToo(db: Database, user: string, issueId: string, on: boolean) {
  const id = uuid.parse(issueId);
  await person(db, user, async (tx) => {
    if (on) await tx.execute(sql`insert into help_issue_votes(issue_id, user_id) select i.id, ${user} from help_issues i where i.id = ${id} on conflict do nothing`);
    else await tx.delete(helpIssueVotes).where(and(eq(helpIssueVotes.issueId, id), eq(helpIssueVotes.userId, user)));
  });
  return knownIssues(db, user);
}

export async function whatsNew(db: Database, user: string): Promise<HelpNews[]> {
  return person(db, user, async (tx) => (await tx.select().from(helpNews).where(isNotNull(helpNews.publishedAt)).orderBy(desc(helpNews.publishedAt)).limit(50))
    .map((row) => ({ id: row.id, title: row.title, body: row.body, picture: row.picture, publishedAt: row.publishedAt!.toISOString() })));
}
