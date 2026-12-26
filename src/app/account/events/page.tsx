import { Button } from "@/components/ui/button";
import Link from "next/link";
import { PageTitle } from "@/components/shell/page-chips";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { clockLocale } from "@/server/clock-locale";
import { communitiesEnabled } from "@/server/communities-mode";
import { freeCreateOptions } from "@/server/free-create";
import { pageSession } from "@/server/page-session";
import { parseEventView, personalEventList, personalEventViews } from "@/server/personal-events";
import { serverNow } from "@/server/event-page";
import { withRsvpWays } from "@/server/personal-rsvp";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { InlineRsvp } from "@/components/events/inline-rsvp";
import { toolHeaderClass, toolMainClass } from "@/components/personal/tool-screen-classes";
import { cn } from "@/lib/utils";
import { EventsScreen } from "@/components/communities/phone/events";
import { toPhoneEvents } from "@/lib/phone-events";
import { EventCard } from "@/components/events/event-card";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("myEvents") }; }

/**
 * The free app's Events tab: Upcoming, Going and Past (the page URL is the state; the phone pills switch it). Read across the person's joined communities
 * through each ministry's own member event list (no new tables). An event opens on its community page, where RSVP and the join link already live.
 */
export default async function PersonalEventsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), db = getDb(), view = parseEventView((await searchParams).view), now = serverNow();
  const t = await getTranslations("PersonalHome.events"), brand = (await getTranslations("Invitations"))("personalBrand");
  const [events, create] = await Promise.all([personalEventList(db, session.user.id, view, now), freeCreateOptions(db, session.user.id)]);
  if (events === undefined) notFound();
  // Who can answer from this list, and by which route (past events take no answer).
  const answerable = view === "past" ? events.map((row) => ({ ...row, way: null }))
    : (await withRsvpWays(db, session.user.id, events)).map((row) => (row.event.status === "cancelled" ? { ...row, way: null } : row));
  // An event the person answered opens their own registration (code, calendar, answer); any other opens its usual page.
  // A past event keeps its usual page, where a replay is.
  const pageOf = (event: (typeof answerable)[number]["event"], tenantId: string, href: string | null) => event.rsvp && event.rsvp !== "not_going" && Date.parse(event.endsAt) > now ? `/account/events/${tenantId}/${event.id}` : href;
  const cancelledWord = (await getTranslations("MyRegistration"))("cancelled");
  const locale = await getLocale(), clocks = await clockLocale(session.user.id), rows = answerable.map(({ event, slug, tenantId, href, way }) => {
    const row = { ...toPhoneEvents([event], now, locale, clocks, cancelledWord)[0], tenantId, slug, href: pageOf(event, tenantId, href) ?? undefined };
    return way?.kind === "public" ? { ...row, publicRsvp: { handle: way.handle, slug: way.slug } } : way ? row : { ...row, open: false };
  });
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "events", page: view, signedIn: true, name: session.user.name, returnTo: "/account/events", create };
  // Upcoming, Going and Past: the same page addresses on a phone and on desktop.
  const views = personalEventViews.map((id) => ({ id, label: t(`view.${id}`), active: id === view, href: id === "upcoming" ? "/account/events" : `/account/events?view=${id}` }));
  const discover = <Button asChild size="responsive"><Link href="/discover?type=event" prefetch={false}>{t("discover")}</Link></Button>;
  return <DiscoverFrame signedIn tab="events" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={cn(freePhoneHeaderClass(phone.unified), toolHeaderClass)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="cp lg:hidden" data-personal-events={view}><EventsScreen bare events={rows} emptyText={t(`${view}Empty`)} emptyAction={discover} listTitle={t("title")}
      chips={{ label: t("views"), chips: views }} /></div>
    <div className="space-y-4 max-lg:hidden" data-personal-events-desktop={view}>
      <PageTitle pair="calendar" current="events" only={personalAppGates().tools ? undefined : ["events"]} />
      <ChipRow label={t("views")} labelHidden className="mx-0 px-0" chips={views} />
      {answerable.length ? <ul className="space-y-3">{answerable.map(({ event, tenantId, href, way }) => <li key={`${tenantId}:${event.id}`} className="flex flex-wrap items-center justify-end gap-x-3 rounded-2xl bg-card shadow-soft">
        <EventCard event={event} clocks={clocks} now={now} href={pageOf(event, tenantId, href) ?? undefined} className="min-w-0 flex-1 rounded-2xl border-0 bg-transparent shadow-none" tile="calendar" />
        {way && <InlineRsvp tenantId={tenantId} event={event} publicRsvp={way.kind === "public" ? { handle: way.handle, slug: way.slug } : undefined} />}
      </li>)}</ul> : <EmptyState illustration="emptyEvents" title={t(`${view}Empty`)} action={discover} />}
    </div>
  </DiscoverFrame>;
}
