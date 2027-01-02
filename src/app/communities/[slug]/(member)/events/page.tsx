import { clockLocale } from "@/server/clock-locale";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { forumContext } from "@/server/community-forum";
import { listComingEvents, listEvents } from "@/server/events";
import { orNotFound, requireEvents, serverNow } from "@/server/event-page";
import { pageSession } from "@/server/page-session";
import { OneSize } from "@/components/phone-nav/one-size";
import { phoneDevice } from "@/server/reader-zone";
import { EventsBoard } from "@/components/events/events-board";
import { dateKey, monthKey, parseDate, parseEventsView, parseMonth, pastRange, viewRange, type EventItem } from "@/lib/event-view";
import { PhoneListHead } from "@/components/phone-nav/phone-list-head";
import Link from "next/link";
import { CalendarSync } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getLocale } from "next-intl/server";
import { EventsScreen } from "@/components/communities/phone/events";
import { toPhoneEvents } from "@/lib/phone-events";
import { withMemberRsvpWays } from "@/server/personal-rsvp";

/** The computer's screen, which a phone leaves out when it has its own (`only`). */
function Sized({ only, phoneDevice, children }: { only: boolean; phoneDevice: boolean; children: React.ReactNode }) {
  return only ? <OneSize show="computer" phoneDevice={phoneDevice}>{children}</OneSize> : children;
}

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
  const range = viewRange(view, month, date) ?? (filter === "past" ? pastRange(now) : null);
  const events = await orNotFound(range ? listEvents(getDb(), session.user.id, ctx.tenantId, range) : listComingEvents(getDb(), session.user.id, ctx.tenantId, now)) as EventItem[];
  const past = view === "list" && filter === "upcoming" && events.length === 0 ? await orNotFound(listEvents(getDb(), session.user.id, ctx.tenantId, pastRange(now))) as EventItem[] : [];
  const t = await getTranslations("Events"), base = `/communities/${ctx.slug}/events`;
  // Phones (founder mockup): "Gather together" with Upcoming and Going; the calendar and past lists keep their existing phone layout.
  const cp = view === "list" && filter === "upcoming" && (events.length > 0 || past.length === 0), locale = await getLocale();
  const clocks = await clockLocale(session.user.id);
  // Phones offer an answer in the list, so each event carries how this person can give one (an owner also sees events no community admits them to).
  const answerable = cp ? await withMemberRsvpWays(getDb(), session.user.id, ctx.tenantId, events) : [];
  const phoneEvents = answerable.flatMap(({ event, way }) => toPhoneEvents([event], now, locale, clocks).map((row) =>
    way?.kind === "public" ? { ...row, publicRsvp: { handle: way.handle, slug: way.slug } } : way ? row : { ...row, open: false }));
  // With a phone version, only one of the two is built (OneSize); the past list and the calendar have one layout for both.
  const onPhone = await phoneDevice();
  return <>{cp && <div className="cp cp-main lg:hidden" data-community-events=""><OneSize show="phone" phoneDevice={onPhone}><EventsScreen tenantId={ctx.tenantId} slug={ctx.slug} events={phoneEvents} /></OneSize></div>}
  <section data-phone-shell="list" className={`min-w-0 p-4 lg:p-6${cp ? " max-lg:hidden" : ""}`} aria-labelledby="events-title">
    <Sized only={cp} phoneDevice={onPhone}>
      <PhoneListHead className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 max-lg:sr-only">
          <h2 id="events-title" className="text-xl font-semibold">{t(view === "list" ? (filter === "past" ? "pastEvents" : "upcoming") : "calendar")}</h2>
          {/* M20, desktop: the same calendar sync screen the phone Upcoming menu opens. */}
          <Button asChild variant="outline" className="min-h-11 max-lg:hidden"><Link href={`/account/preferences/calendar?from=${encodeURIComponent(ctx.slug)}`} prefetch={false} data-events-sync-desktop=""><CalendarSync aria-hidden="true" />{t("calendarSync")}</Link></Button>
        </div>
        <EventsBoard events={events} view={view} month={monthKey(month)} date={dateKey(date)} base={base} detail={base} now={now} clocks={clocks}
          phone={{ filter, past, menu: <span /> }} />
      </PhoneListHead>
    </Sized>
  </section></>;
}
