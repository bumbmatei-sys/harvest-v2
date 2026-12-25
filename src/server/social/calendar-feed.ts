import { createHash, randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Database, Transaction } from "../../db/client";
import { socialCalendarFeeds, workspaces } from "../../db/schema";
import { calendarText, calendarTimestamp, fold } from "../../lib/event-calendar";
import { platformLabels } from "../../lib/social/labels";
import { isSocialPlatform } from "../../lib/social/platforms";
import { appLink } from "../../lib/site-address";
import { message } from "../../i18n/messages";
import { AccessError } from "../permissions";
import { isMinistryClosing, withTenant } from "../tenancy";
import { horizonDays } from "./posting-schedules";
import { auditPublish, recordId, unavailable, withPublish } from "./publish-access";
import { assertEnabled, defaultSocialDeps, type SocialDeps } from "./registry";

/**
 * A person's private, read-only calendar subscription link for their ministry's scheduled social posts (title and time only).
 * Opt-in per person and per ministry, nothing is created until they ask. The secret is 32 random bytes, shown once in the link; only its SHA-256 is stored.
 * Every refresh re-reads the posts as that person, so leaving the ministry or losing Social access stops the feed at once (the row also goes with the membership).
 * Off wherever Social is off (production today).
 */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** Posts that slipped past their time by up to a day still show; anything published, cancelled or failed drops out on the next refresh. */
const PAST_MS = 86_400_000;
const LIMIT = 500;
const TITLE_MAX = 80;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const socialCalendarFeedPath = (token: string) => `/api/feeds/social/${token}.ics`;
const feedLink = (token: string) => appLink(socialCalendarFeedPath(token));

export type SocialCalendarFeedState = { active: boolean; createdAt: string | null };

/** Reading and removing your own link needs only membership, so a link can always be withdrawn, even after Social access ends. */
async function withOwnLink<T>(db: Database, user: string, workspace: string, deps: SocialDeps, run: (tx: Transaction, tenant: string) => Promise<T>) {
  assertEnabled(deps);
  try { return await withTenant(db, user, recordId(workspace), "workspace:read", run, { allowClosing: true }); }
  catch (error) {
    if (error instanceof AccessError && error.status === 403) throw unavailable();
    throw error;
  }
}

/** Whether this person has a link in this ministry. The link itself is never shown again. */
export function socialCalendarFeedState(db: Database, user: string, workspace: string, deps = defaultSocialDeps()): Promise<SocialCalendarFeedState> {
  return withOwnLink(db, user, workspace, deps, async (tx, tenant) => {
    const [row] = await tx.select({ createdAt: socialCalendarFeeds.createdAt }).from(socialCalendarFeeds)
      .where(and(eq(socialCalendarFeeds.tenantId, tenant), eq(socialCalendarFeeds.userId, user)));
    return { active: Boolean(row), createdAt: row?.createdAt.toISOString() ?? null };
  });
}

/** Creates the link, or replaces it (the old address stops working). Returns the address once. */
export function createSocialCalendarFeed(db: Database, user: string, workspace: string, deps = defaultSocialDeps()) {
  return withPublish(db, user, workspace, deps, async (tx, tenant) => {
    const token = randomBytes(32).toString("base64url");
    await tx.delete(socialCalendarFeeds).where(and(eq(socialCalendarFeeds.tenantId, tenant), eq(socialCalendarFeeds.userId, user)));
    // Plain SQL: the app role may insert only these three columns (the time is the database's own).
    const { rows: [row] } = await tx.execute<{ createdAt: Date | string }>(sql`insert into public.social_calendar_feeds (tenant_id, user_id, token_hash)
      values (${tenant}::uuid, ${user}, ${hashToken(token)}) returning created_at as "createdAt"`);
    await auditPublish(tx, tenant, user, "social.calendar_feed.create", user);
    return { active: true, createdAt: new Date(row.createdAt).toISOString(), url: feedLink(token) };
  });
}

/** Removes the link; the address stops working. Removing a link that does not exist is not an error. */
export function revokeSocialCalendarFeed(db: Database, user: string, workspace: string, deps = defaultSocialDeps()) {
  return withOwnLink(db, user, workspace, deps, async (tx, tenant) => {
    const removed = await tx.delete(socialCalendarFeeds).where(and(eq(socialCalendarFeeds.tenantId, tenant), eq(socialCalendarFeeds.userId, user)))
      .returning({ userId: socialCalendarFeeds.userId });
    if (removed.length) await auditPublish(tx, tenant, user, "social.calendar_feed.revoke", user);
    return { active: false as const, createdAt: null };
  });
}

type FeedRow = { id: string; platform: string; content: string; title: string | null; scheduledFor: string | Date; updatedAt: string | Date; version: number };

/** The event title: the post's own title when it has one, else its first line, after the platform name. Never the whole post. */
export function feedTitle(platform: string, title: string | null, content: string) {
  const label = isSocialPlatform(platform) ? platformLabels[platform] : platform;
  // Control characters are not allowed in calendar text; they become spaces before the first line is taken.
  const clean = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ");
  const text = (clean(title ?? "").trim() || clean(content).split(/\r\n|\r|\n/).map(line => line.trim()).find(Boolean) || "").replace(/\s+/g, " ");
  if (!text) return message("SocialCalendarFeed.untitled", { platform: label });
  const chars = [...text];
  return `${label}: ${chars.length > TITLE_MAX ? chars.slice(0, TITLE_MAX - 1).join("") + "…" : text}`;
}

/** iCalendar text for the feed: one 15-minute event per scheduled post, with a stable UID, so calendars update and remove events in place. */
export function socialCalendarFile(ministry: string, rows: FeedRow[], tenant: string, now: Date) {
  const stamp = calendarTimestamp(now.toISOString());
  const events = rows.flatMap(row => {
    const start = new Date(row.scheduledFor);
    return ["BEGIN:VEVENT", `UID:${row.id}.${tenant}@social.harvest`, `DTSTAMP:${stamp}`, `LAST-MODIFIED:${calendarTimestamp(new Date(row.updatedAt).toISOString())}`,
      `DTSTART:${calendarTimestamp(start.toISOString())}`, `DTEND:${calendarTimestamp(new Date(start.getTime() + 15 * 60_000).toISOString())}`,
      `SEQUENCE:${row.version}`, "STATUS:CONFIRMED", "TRANSP:TRANSPARENT", "CLASS:PRIVATE",
      `SUMMARY:${calendarText(feedTitle(row.platform, row.title, row.content))}`, "END:VEVENT"];
  });
  const name = calendarText(message("SocialCalendarFeed.calendarName", { ministry }));
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Harvest//Social posts//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${name}`, "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H", ...events, "END:VCALENDAR", ""].map(fold).join("\r\n");
}

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
const notFound = () => new Response(message("Errors.thisViewIsNotAvailable"), { status: 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });

/**
 * GET /api/feeds/social/{secret}.ics. An unknown, malformed, replaced or removed secret, a person without Social access, and Social switched off
 * all answer the same 404, and a person without Social access loses the link. Nothing about the caller is read or stored by the app.
 */
export async function socialCalendarFeedResponse(db: Database, file: string, deps: SocialDeps = defaultSocialDeps()) {
  try {
    assertEnabled(deps);
    const token = file.endsWith(".ics") ? file.slice(0, -4) : "";
    if (!TOKEN.test(token)) return notFound();
    const { rows: [owner] } = await db.execute<{ tenant_id: string; user_id: string }>(sql`select tenant_id, user_id from public.social_calendar_feed_owner(${hashToken(token)})`);
    if (!owner) return notFound();
    const now = deps.now();
    const body = await withTenant(db, owner.user_id, owner.tenant_id, "social:schedule", async (tx, tenant) => {
      const [ministry] = await tx.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.tenantId, tenant));
      const { rows } = await tx.execute<FeedRow>(sql`select p.id, c.platform, p.content, p.delivery->'options'->>'title' as title,
          p.scheduled_for as "scheduledFor", p.updated_at as "updatedAt", p.version
        from public.social_posts p join public.social_connections c on c.tenant_id = p.tenant_id and c.id = p.connection_id
        where p.tenant_id = ${tenant} and p.status in ('scheduled', 'publishing') and p.scheduled_for is not null
          and p.scheduled_for >= ${new Date(now.getTime() - PAST_MS).toISOString()}::timestamptz
          and p.scheduled_for < ${new Date(now.getTime() + horizonDays * 86_400_000).toISOString()}::timestamptz
        order by p.scheduled_for, p.id limit ${LIMIT}`);
      return socialCalendarFile(ministry?.name ?? "", rows, tenant, now);
    }).catch(async (error: unknown) => {
      // The person lost Social access: the link goes, so it cannot quietly work again if access returns. A closing ministry keeps it for an undo.
      if (error instanceof AccessError && !isMinistryClosing(error)) await db.execute(sql`select public.social_calendar_feed_drop(${hashToken(token)})`);
      throw error;
    });
    return new Response(body, { headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8" } });
  } catch (error) {
    if (error instanceof AccessError) return notFound();
    console.error("social_calendar_feed_failed");
    return new Response(null, { status: 503, headers });
  }
}
