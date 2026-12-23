/** Harvest-owned composition, no kit code: the shared EventCard in a grid, with the shared EmptyState. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { EventCard } from "@/components/events/event-card";
import type { DiscoverEvent } from "@/lib/discover-events";
import type { EventItem } from "@/lib/event-view";

export const discoverEventHref = (event: Pick<DiscoverEvent, "handle" | "slug">) => `/l/${encodeURIComponent(event.handle)}/events/${encodeURIComponent(event.slug)}`;
const asItem = (event: DiscoverEvent): EventItem => ({ id: event.id, title: event.title, description: "", timeZone: event.timeZone, startsAt: event.startsAt, endsAt: event.endsAt, updatedAt: event.startsAt,
  status: "published", version: 0, capacity: null, available: null, rsvp: null, rsvpVersion: 0, canClaimSeat: false, reminderMinutes: null });

/** Public events as cards; each opens its public page, where the RSVP lives. */
export function DiscoverEventCards({ events, now, clocks }: { events: readonly DiscoverEvent[]; now: number; clocks?: string }) {
  const t = useTranslations("DiscoverScreens.events");
  return <ul className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3" data-discover-events="">{events.map((event) => <li key={event.id} className="min-w-0">
    <EventCard event={asItem(event)} now={now} clocks={clocks} href={discoverEventHref(event)} tile="calendar" className="h-full rounded-2xl shadow-soft"
      line={[event.host, event.online ? t("online") : event.place].filter(Boolean).join(" · ")} />
  </li>)}</ul>;
}

/** The "All" view's short row of upcoming events. */
export function DiscoverEventShelf({ events, now, clocks, seeAll }: { events: readonly DiscoverEvent[]; now: number; clocks?: string; seeAll: string }) {
  const t = useTranslations("DiscoverScreens.events");
  return <section aria-labelledby="discover-events" className="space-y-3" data-discover-event-shelf="">
    <header className="flex items-center justify-between gap-3">
      <h2 id="discover-events" className="text-sm font-normal text-muted-foreground lg:text-lg lg:leading-tight lg:font-semibold lg:text-foreground">{t("shelf")}</h2>
      <Link href={seeAll} prefetch={false} className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline">{t("seeAll")}</Link>
    </header>
    <DiscoverEventCards events={events} now={now} clocks={clocks} />
  </section>;
}
