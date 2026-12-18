import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { forumContext } from "@/server/community-forum";
import { listEvents } from "@/server/events";
import { orNotFound, requireEvents, serverNow, upcomingRange } from "@/server/event-page";
import { pageSession } from "@/server/page-session";
import { EventsBoard } from "@/components/events/events-board";
import { dateKey, monthKey, parseDate, parseEventsView, parseMonth, pastRange, viewRange, type EventItem } from "@/lib/event-view";
import { EventsFilterMenu } from "@/components/events/events-phone-menu";
import { PhoneListHead } from "@/components/phone-nav/phone-list-head";
import Link from "next/link";
import { CalendarSync } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getLocale } from "next-intl/server";
import { EventsScreen, type PhoneEvent } from "@/components/communities/phone/events";
import { eventPhase, formatLongDay } from "@/lib/event-view";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ view?: string; month?: string; date?: string; filter?: string }> };

// C14: the community Events tab. Upcoming list or month calendar over the events this member can see; the server decides which those are.
export default async function EventsPage({ params, searchParams }: Props) {
  requireEvents();
  const session = await pageSession("personal"), { slug } = await params, query = await searchParams;
  const ctx = await forumContext(getDb(), session.user.id, slug);
  if (!ctx) redirect(`/communities/${encodeURIComponent(slug)}`);
  const now = serverNow(), view = parseEventsView(query.view), month = parseMonth(query.month, new Date(now)), date = parseDate(query.date, new Date(now));
  // Phones (Eden 21/24): Upcoming or Past from the small menu; with nothing coming up, the latest past events under the empty state. Members never see drafts.
  const filter = view === "list" && query.filter === "past" ? "past" : "upcoming";
  const range = viewRange(view, month, date) ?? (filter === "past" ? pastRange(now) : upcomingRange(now));
  const events = await orNotFound(listEvents(getDb(), session.user.id, ctx.tenantId, range)) as EventItem[];
  const past = view === "list" && filter === "upcoming" && events.length === 0 ? await orNotFound(listEvents(getDb(), session.user.id, ctx.tenantId, pastRange(now))) as EventItem[] : [];
  const t = await getTranslations("Events"), base = `/communities/${ctx.slug}/events`;
  // Phones (founder mockup): "Gather together" with Upcoming and Going; the calendar and past lists keep their existing phone layout.
  const cp = view === "list" && filter === "upcoming" && (events.length > 0 || past.length === 0), locale = await getLocale();
  const time = (value: string, timeZone: string) => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(new Date(value));
  const phoneEvents: PhoneEvent[] = events.filter((event) => event.status === "published").map((event) => {
    const phase = eventPhase(event, now), start = new Date(event.startsAt);
    return { id: event.id, title: event.title, description: event.description, location: event.location ?? null, date: formatLongDay(event.startsAt, event.timeZone, locale), time: `${time(event.startsAt, event.timeZone)}–${time(event.endsAt, event.timeZone)}`,
      month: new Intl.DateTimeFormat(locale, { month: "short", timeZone: event.timeZone }).format(start).replace(".", "").toUpperCase(), day: new Intl.DateTimeFormat(locale, { day: "2-digit", timeZone: event.timeZone }).format(start),
      going: event.capacity !== null && event.available !== null ? event.capacity - event.available : null, capacity: event.capacity, rsvp: event.rsvp, rsvpVersion: event.rsvpVersion,
      full: event.capacity !== null && event.available === 0, canClaimSeat: event.canClaimSeat, open: phase === "upcoming" || phase === "live" };
  });
  return <>{cp && <div className="cp cp-main lg:hidden" data-community-events=""><EventsScreen tenantId={ctx.tenantId} slug={ctx.slug} events={phoneEvents} menu={<EventsFilterMenu base={base} month={monthKey(month)} current="upcoming" sync={`/account/preferences/calendar?from=${encodeURIComponent(ctx.slug)}`} />} /></div>}
  <section data-phone-shell="list" className={`min-w-0 p-4 lg:p-6${cp ? " max-lg:hidden" : ""}`} aria-labelledby="events-title">
    <PhoneListHead className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 max-lg:sr-only">
        <h2 id="events-title" className="text-xl font-semibold">{t(view === "list" ? (filter === "past" ? "pastEvents" : "upcoming") : "calendar")}</h2>
        {/* M20, desktop: the same calendar sync screen the phone Upcoming menu opens. */}
        <Button asChild variant="outline" className="min-h-11 max-lg:hidden"><Link href={`/account/preferences/calendar?from=${encodeURIComponent(ctx.slug)}`} prefetch={false} data-events-sync-desktop=""><CalendarSync aria-hidden="true" />{t("calendarSync")}</Link></Button>
      </div>
      <EventsBoard events={events} view={view} month={monthKey(month)} date={dateKey(date)} base={base} detail={base} now={now}
        phone={{ filter, past, menu: <EventsFilterMenu base={base} month={monthKey(month)} current={view === "calendar" ? "calendar" : filter} sync={`/account/preferences/calendar?from=${encodeURIComponent(ctx.slug)}`} /> }} />
    </PhoneListHead>
  </section></>;
}
