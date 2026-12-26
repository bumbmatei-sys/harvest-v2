import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { eventCalendarFile } from "../lib/event-calendar";
import { communityReplay } from "./community-extras";
import { checkinScreenEnabled, eventsEnabled } from "./events-mode";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

type Row = {
  tenantId: string; eventId: string; title: string; description: string; startsAt: string; endsAt: string; updatedAt: string; version: number;
  timeZone: string; status: "published" | "cancelled"; location: string | null; rsvp: "going" | "maybe" | "waitlisted"; reminderMinutes: number | null;
  hostName: string | null; communitySlug: string | null; publicPath: string | null; cancelMessage: string | null;
};
export type MyEvent = Row & {
  calendarPath: string;
  /** The check-in pass, only for a registration that is going to an event not yet over. */
  passPath: string | null;
  /** When the person asked to be reminded. Nothing is sent; screens may show it. */
  remindAt: string | null;
  replay: Awaited<ReturnType<typeof communityReplay>> extends { replay: infer R } | null ? R | null : never;
};

async function myRows(db: Database, userId: string) {
  return withUser(db, userId, async (tx) => (await tx.execute<{ events: Row[] }>(sql`select public.my_events() as events`)).rows[0].events);
}

/** The person's registrations with the page each one opens (their community's event page, else the public one), for Events, Calendar and Activity. Empty while Events are off. */
export async function listMyRegistrations(db: Database, userId: string) {
  if (!eventsEnabled()) return [];
  return (await myRows(db, userId)).map((row) => ({ ...row, href: row.status === "published" && row.communitySlug ? `/communities/${encodeURIComponent(row.communitySlug)}/events/${row.eventId}` : row.publicPath }));
}

/** The reminders that are due: the person is going, the event's reminder time has passed and the event is not over. Shown in the app; nothing is sent. */
export async function dueEventReminders(db: Database, userId: string, now = Date.now()) {
  return (await listMyRegistrations(db, userId)).flatMap((row) => {
    if (row.status !== "published" || row.rsvp !== "going" || !row.reminderMinutes) return [];
    const at = Date.parse(row.startsAt) - row.reminderMinutes * 60_000;
    return at <= now && Date.parse(row.endsAt) > now ? [{ key: `${row.tenantId}-${row.eventId}`, title: row.title, href: row.href ?? "/account/events", at: new Date(at).toISOString(), startsAt: new Date(row.startsAt).toISOString(), timeZone: row.timeZone }] : [];
  });
}

/** A person's own event registrations in every ministry: the ones they still have access to. `undefined` when Events are off. */
export async function listMyEvents(db: Database, userId: string, now = Date.now()): Promise<MyEvent[] | undefined> {
  if (!eventsEnabled()) return undefined;
  const rows = await myRows(db, userId), checkins = checkinScreenEnabled(process.env);
  return Promise.all(rows.map(async (row) => {
    const ended = Date.parse(row.endsAt) <= now, published = row.status === "published";
    let replay: MyEvent["replay"] = null;
    if (ended && published && row.communitySlug) {
      try { replay = (await communityReplay(db, userId, row.communitySlug, row.eventId) as { replay: MyEvent["replay"] } | null)?.replay ?? null; } catch { /* no replay for this person */ }
    }
    return {
      ...row, replay,
      calendarPath: `/api/account/events/${row.tenantId}/${row.eventId}/calendar`,
      passPath: checkins && published && !ended && row.rsvp === "going" ? `/api/workspaces/${row.tenantId}/events/${row.eventId}/pass` : null,
      remindAt: published && !ended && row.reminderMinutes ? new Date(Date.parse(row.startsAt) - row.reminderMinutes * 60_000).toISOString() : null,
    };
  }));
}

/** The calendar file for one of the person's own registrations, with the same facts they can see in the list. */
export async function myEventCalendarFile(db: Database, userId: string, tenantId: string, eventId: string) {
  const ids = z.tuple([z.uuid(), z.uuid()]).safeParse([tenantId, eventId]);
  const row = eventsEnabled() && ids.success ? (await myRows(db, userId)).find((item) => item.tenantId === ids.data[0] && item.eventId === ids.data[1]) : undefined;
  if (!row) throw new AccessError(404, message("Errors.communityNotFound"));
  return new Response(eventCalendarFile({ ...row, id: row.eventId }, row.tenantId), { headers: {
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": `attachment; filename="event-${row.eventId}.ics"`,
    "Cache-Control": "private, no-store",
  } });
}

export type MyEventLink = { url: string | null; opensAt: string } | null;
/** The person's own join link: null unless they are Going to an online event they may still enter; `url` stays empty until the link opens. */
export async function myEventLink(db: Database, userId: string, tenantId: string, eventId: string): Promise<MyEventLink> {
  const ids = z.tuple([z.uuid(), z.uuid()]).safeParse([tenantId, eventId]);
  if (!eventsEnabled() || !ids.success) return null;
  const result = await withUser(db, userId, async (tx) => (await tx.execute<{ result: { outcome: "ok" | "none"; url: string | null; opensAt: string } }>(
    sql`select public.event_my_link(${ids.data[0]}::uuid, ${ids.data[1]}::uuid) as result`)).rows[0].result);
  return result.outcome === "ok" ? { url: result.url, opensAt: new Date(result.opensAt).toISOString() } : null;
}

/** One of the person's own registrations, for its page. Undefined while Events are off. */
export async function myRegistration(db: Database, userId: string, tenantId: string, eventId: string, now = Date.now()) {
  return (await listMyEvents(db, userId, now))?.find((row) => row.tenantId === tenantId && row.eventId === eventId) ?? null;
}
