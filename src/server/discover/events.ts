import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../db/client";
import { eventsEnabled } from "../events-mode";
import { eventWindows, type DiscoverEvent, type EventWindow } from "../../lib/discover-events";
import { discoverGateOpen } from "./gate";

export const eventsPageSize = 24;
export const eventShelfSize = 6;

const cursor = z.tuple([z.iso.datetime(), z.uuid()]);
/** The page URL's search: words, window and where the next page starts (`startsAt_id`). Anything else is read as the default. */
export function parseEventSearch(params: Record<string, string | string[] | undefined>) {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const q = one(params.q)?.trim().slice(0, 80) || undefined;
  const when: EventWindow = eventWindows.find((value) => value === one(params.when)) ?? "upcoming";
  const after = cursor.safeParse(one(params.after)?.split("_"));
  return { q, when, after: after.success ? after.data : undefined };
}
export type EventSearch = ReturnType<typeof parseEventSearch>;

const missingFunction = (error: unknown) => {
  for (let current = error as { code?: string; cause?: unknown } | undefined; current; current = current.cause as typeof current) if (current.code === "42883") return true;
  return false;
};

/** Whether this deployment offers public events in Discover at all (the chip shows only then). */
export const searchesPublicEvents = () => eventsEnabled() && discoverGateOpen();

/**
 * Listed public events by the database's own search (`public.public_event_search`, which decides what may be shown). Null when events are not offered here:
 * Events or Discover is off, or the database has no such search yet.
 */
export async function searchPublicEvents(db: Database, search: EventSearch, limit = eventsPageSize, now = Date.now()): Promise<{ items: DiscoverEvent[]; next: string | null } | null> {
  if (!eventsEnabled() || !discoverGateOpen()) return null;
  const days = search.when === "week" ? 7 : search.when === "month" ? 30 : null;
  const from = new Date(now).toISOString(), to = days ? new Date(now + days * 86_400_000).toISOString() : null;
  const [afterStart, afterId] = search.after ?? [null, null];
  try {
    const { rows: [row] } = await db.execute<{ found: DiscoverEvent[] | null }>(sql`select public.public_event_search(${search.q ?? null}::text, ${from}::timestamptz, ${to}::timestamptz,
      ${afterStart}::timestamptz, ${afterId}::uuid, ${limit + 1}::int) as found`);
    const found = (row?.found ?? []).map((item) => ({ ...item, startsAt: new Date(item.startsAt).toISOString(), endsAt: new Date(item.endsAt).toISOString() }));
    const items = found.slice(0, limit), last = items.at(-1);
    return { items, next: found.length > limit && last ? `${last.startsAt}_${last.id}` : null };
  } catch (error) {
    if (missingFunction(error)) return null;
    throw error;
  }
}
