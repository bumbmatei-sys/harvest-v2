import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { calendarText, calendarTimestamp, fold, type CalendarEvent } from "../lib/event-calendar";
import { appLink } from "../lib/site-address";
import { requireAccount } from "./account-lock";
import { withUser } from "./tenancy";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const headers = {
  "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

export function communityCalendarState(db: Database, user: string) {
  return withUser(db, user, async (tx) => {
    const { rows: [row] } = await tx.execute<{ created_at: Date | string }>(sql`
      select community_calendar_created_at as created_at from public.user_profiles
      where user_id = ${user} and community_calendar_created_at is not null`);
    return { active: Boolean(row), createdAt: row ? new Date(row.created_at).toISOString() : null };
  });
}

export function resetCommunityCalendar(db: Database, user: string) {
  return withUser(db, user, async (tx) => {
    await requireAccount(tx, user);
    const token = randomBytes(32).toString("base64url");
    const { rows: [row] } = await tx.execute<{ created_at: Date | string }>(sql`
      insert into public.user_profiles (user_id, community_calendar_hash, community_calendar_created_at) values (${user}, ${hash(token)}, now())
      on conflict (user_id) do update set community_calendar_hash = ${hash(token)}, community_calendar_created_at = now(), updated_at = now()
      returning community_calendar_created_at as created_at`);
    return { active: true, createdAt: new Date(row.created_at).toISOString(), url: appLink(`/api/feeds/communities/${token}.ics`) };
  });
}

export function revokeCommunityCalendar(db: Database, user: string) {
  return withUser(db, user, async (tx) => {
    await tx.execute(sql`update public.user_profiles set community_calendar_hash = null, community_calendar_created_at = null, updated_at = now()
      where user_id = ${user} and community_calendar_created_at is not null`);
    return { active: false, createdAt: null };
  });
}

type FeedEvent = Pick<CalendarEvent, "id" | "title" | "startsAt" | "endsAt" | "updatedAt" | "status" | "version"> & { tenantId: string };

export function communityCalendarFile(events: FeedEvent[]) {
  const entries = events.flatMap((event) => {
    const stamp = calendarTimestamp(event.updatedAt);
    return [
      "BEGIN:VEVENT", `UID:${event.id}.${event.tenantId}@events.harvest`,
      `DTSTAMP:${stamp}`, `LAST-MODIFIED:${stamp}`,
      `DTSTART:${calendarTimestamp(event.startsAt)}`, `DTEND:${calendarTimestamp(event.endsAt)}`,
      `SEQUENCE:${event.version}`, `STATUS:${event.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
      "CLASS:PRIVATE", `SUMMARY:${calendarText(event.title.replace(/[\u0000-\u001f\u007f]/g, " "))}`, "END:VEVENT",
    ];
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Harvest//Community events//EN", "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
    ...entries, "END:VCALENDAR", ""].map(fold).join("\r\n");
}

const missing = () => new Response(message("Errors.thisViewIsNotAvailable"), {
  status: 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
});

export async function communityCalendarFeedResponse(db: Database | null, file: string) {
  const token = /^([A-Za-z0-9_-]{43})\.ics$/.exec(file)?.[1];
  if (!db || !token) return missing();
  try {
    const { rows: [row] } = await db.execute<{ events: FeedEvent[] | null }>(sql`
      select public.community_calendar_feed_events(${hash(token)}) as events`);
    if (!row?.events) return missing();
    return new Response(communityCalendarFile(row.events), { headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8" } });
  } catch {
    console.error("community_calendar_feed_failed");
    return new Response(null, { status: 503, headers });
  }
}
