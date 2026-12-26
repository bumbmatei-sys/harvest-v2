import "server-only";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { eventNotices, workspaces } from "../db/schema";
import type { FeedItem } from "../lib/notification-feed";
import { personalNoticeCommunities } from "../lib/personal-home";
import { ministryHomePath } from "../lib/ministry-landing";
import { joinedCommunities } from "./community-joining";
import { communityLiveEnabled } from "./community-live";
import { fileScanOn } from "./files/scan-gate";
import { listMyEvents } from "./my-events";
import { AccessError } from "./permissions";
import { withTenant, withUser } from "./tenancy";

/** "This ministry is closing", for its owners and admins: named from the ministry itself, read only while the person is still in it. */
async function closingFeed(db: Database, userId: string, rows: (typeof eventNotices.$inferSelect)[]): Promise<(FeedItem & { tenantId: string })[]> {
  const items = await Promise.all(rows.filter((row) => row.kind === "ministry_closing").map(async (row) => {
    const name = await withTenant(db, userId, row.tenantId, "workspace:read", async (tx, tenantId) =>
      (await tx.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.tenantId, tenantId)))[0]?.name ?? null, { allowClosing: true })
      .catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
    return name ? { source: "event" as const, id: row.id, kind: "event_ministry_closing", subject: name, actorName: null, createdAt: row.createdAt.toISOString(), unread: !row.readAt, href: ministryHomePath(row.tenantId), tenantId: row.tenantId } : null;
  }));
  return items.filter((item) => item !== null);
}

/**
 * "This event changed" notices for the signed-in person. The rows hold ids only: each is shown with the title from the person's own events, read
 * with their current access, so one they may no longer see is left out.
 */
export async function eventFeed(db: Database, userId: string): Promise<(FeedItem & { tenantId: string })[]> {
  const rows = await withUser(db, userId, (tx) => tx.select().from(eventNotices).where(eq(eventNotices.recipientUserId, userId)).orderBy(desc(eventNotices.createdAt)).limit(50));
  const reminders = [...await liveReminderFeed(db, userId), ...await servingFeed(db, userId), ...await fileFeed(db, userId), ...await closingFeed(db, userId, rows)];
  if (!rows.some((row) => row.eventId)) return reminders;
  const mine = await listMyEvents(db, userId) ?? [];
  return [...reminders, ...rows.flatMap((row) => {
    const event = mine.find((item) => item.tenantId === row.tenantId && item.eventId === row.eventId);
    // One date of an event put back is named by its day, so a repeating event does not read as all back.
    const subject = event && row.kind === "restored" ? `${event.title}, ${new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: event.timeZone }).format(new Date(event.startsAt))}` : event?.title;
    return event ? [{ source: "event" as const, id: row.id, kind: `event_${row.kind}`, subject: subject!, actorName: null, createdAt: row.createdAt.toISOString(), unread: !row.readAt, href: `/account/events/${row.tenantId}/${row.eventId}`, tenantId: row.tenantId }] : [];
  })];
}

/** Shift cancelled and shift reminder for someone who serves in a ministry without being a member of it (0375); a member reads them there. */
async function servingFeed(db: Database, userId: string, read: string[] | "all" | null = null): Promise<(FeedItem & { tenantId: string })[]> {
  const ids = read === null || read === "all" ? sql`null` : sql`array[${sql.join(read.map((id) => sql`${id}`), sql`, `)}]::uuid[]`;
  const { rows: [{ items }] } = await withUser(db, userId, (tx) => tx.execute<{ items: { id: string; tenantId: string; ministryName: string; kind: string; title: string; createdAt: string; readAt: string | null }[] }>(
    sql`select public.serving_notices(${read !== null}, ${ids}) as items`));
  return items.map((item) => ({ source: "roster" as const, id: item.id, kind: item.kind, subject: item.title, actorName: item.ministryName, createdAt: new Date(item.createdAt).toISOString(),
    unread: !item.readAt, href: "/account/serving", tenantId: item.tenantId }));
}

/** An upload of theirs that the virus check blocked, or could not check in time (0400). Their own only; no mail. */
async function fileFeed(db: Database, userId: string): Promise<(FeedItem & { tenantId: string })[]> {
  if (!fileScanOn()) return [];
  const { rows } = await withUser(db, userId, (tx) => tx.execute<{ id: string; tenant_id: string; table_name: string; name: string; state: string; decided_at: string; read_at: string | null }>(sql`select * from public.file_scan_notices()`));
  return rows.map((row) => ({ source: "file" as const, id: row.id, kind: row.state === "infected" ? "file_blocked" : "file_unchecked", subject: row.name, actorName: null, createdAt: new Date(row.decided_at).toISOString(),
    unread: !row.read_at, href: row.table_name === "community_files" ? "/communities" : `/workspaces/${row.tenant_id}/files`, tenantId: row.tenant_id }));
}

/** "Starting soon" for livestreams in the person's communities (0327): written when due, on this read, and only while the start still holds. */
async function liveReminderFeed(db: Database, userId: string): Promise<(FeedItem & { tenantId: string })[]> {
  if (!communityLiveEnabled()) return [];
  const slugs = (await joinedCommunities(db, userId)).slice(0, personalNoticeCommunities).map((community) => community.slug);
  if (!slugs.length) return [];
  const { rows: [{ items }] } = await withUser(db, userId, (tx) => tx.execute<{ items: { id: string; tenantId: string; slug: string; eventId: string; title: string; createdAt: string; readAt: string | null }[] }>(
    sql`select public.community_live_reminders(array[${sql.join(slugs.map((slug) => sql`${slug}`), sql`, `)}]::text[]) as items`));
  return items.map((item) => ({ source: "event" as const, id: item.id, kind: "live_reminder", subject: item.title, actorName: null, createdAt: new Date(item.createdAt).toISOString(),
    unread: !item.readAt, href: `/communities/${item.slug}/live?event=${item.eventId}`, tenantId: item.tenantId }));
}

export async function readEventNotices(db: Database, userId: string, ids: string[] | "all") {
  await withUser(db, userId, (tx) => tx.update(eventNotices).set({ readAt: new Date() })
    .where(and(eq(eventNotices.recipientUserId, userId), isNull(eventNotices.readAt), ids === "all" ? undefined : inArray(eventNotices.id, ids))));
  await servingFeed(db, userId, ids);
  if (fileScanOn()) await withUser(db, userId, (tx) => tx.execute(sql`select public.file_scan_read(${ids === "all" ? sql`null` : sql`array[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::uuid[]`})`));
}
