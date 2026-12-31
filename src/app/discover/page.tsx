import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { communitiesEnabled } from "@/server/communities-mode";
import { loadDiscoverBrowse } from "@/server/discover/browse";
import { optionalSession } from "@/server/page-session";
import { getDb } from "@/db/client";
import { freeCreateOptions } from "@/server/free-create";
import { discoverScope, publicReadCharge } from "@/server/public-read-limit";
import { activeFilterCount, filtersToParams, parseFilters } from "@/lib/discover-ui";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { DiscoverBrowser } from "@/components/discover/discover-browser";
import { DiscoverPhone } from "@/components/discover/discover-phone";
import { searchDiscover } from "@/server/discover/public";
import { discoverGateOpen, discoverRouteDeps } from "@/server/discover/gate";
import { serverNow } from "@/server/event-page";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { discoverTypes } from "@/lib/discover-taxonomy";
import { LegacyDiscover, type Props } from "./legacy";
import { eventShelfSize, parseEventSearch, searchPublicEvents, searchesPublicEvents } from "@/server/discover/events";
import { clockLocale } from "@/server/clock-locale";
import { hasAnyFilter } from "@/lib/discover-ui";
import { DiscoverEventShelf } from "@/components/discover/event-results";
import { DiscoverEvents } from "@/components/discover/discover-events";

// Unified Discover (communities, courses, products). Results come from the sanitized, approved listings only (the database function re-checks every rule); nothing is cached.
// While the unified gate is closed (production) the page is the communities-only one it has always been.
export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return communitiesEnabled() ? { title: (await getTranslations("Discover"))("title") } : {};
}

export default async function DiscoverPage(props: Props) {
  if (!communitiesEnabled()) notFound();
  // Shares the per-visitor Discover budgets with the listing and search APIs; over one nothing is read.
  const limited = (await publicReadCharge(await headers(), discoverScope(await props.searchParams))).limited;
  if (!discoverGateOpen()) return <LegacyDiscover {...props} limited={limited} />;
  const query = await props.searchParams as Record<string, string | string[] | undefined>, filters = parseFilters(query), t = await getTranslations("DiscoverScreens");
  const session = await optionalSession().catch(() => null), user = session?.user.id ?? null;
  // Saved (signed in only): a visitor who opens a Saved link signs in first and comes back to it.
  if (filters.saved && !user) redirect(`/sign-in?next=${encodeURIComponent(`/discover?${filtersToParams(filters)}`)}`);
  const { initial, failed, savedKeys, shelves } = await loadDiscoverBrowse(filters, user, limited);
  const brand = (await getTranslations("Invitations"))("personalBrand");
  // Phone (Harvest Mobile free app, M2, founder 4 Dec 2026): the free app's top bar (profile, the Discover pill, app search) and its dock (the type
  // pills above the bottom tabs); no big title (the h1 stays for screen readers), the search row first. Desktop keeps the brand header.
  const discoverHref = (type?: typeof discoverTypes[number]) => `/discover?${filtersToParams({ ...filters, type })}`.replace(/\?$/, "");
  const create = user && unifiedNavEnabled() ? await freeCreateOptions(getDb(), user) : undefined;
  // Events are a view of their own: public events are not listings, so they have their own search and cards.
  const unified = unifiedNavEnabled(), eventsView = query.type === "event", now = serverNow(), eventSearch = parseEventSearch(query);
  // Price, category, language and Saved narrow listings only, so events step aside on All while one is on.
  const listingFilters = activeFilterCount(filters) > 0 || !!filters.saved;
  const events = limited || (!eventsView && (filters.type || listingFilters)) ? null
    : await searchPublicEvents(getDb(), eventsView ? eventSearch : parseEventSearch({ q: filters.q }), eventsView ? undefined : eventShelfSize, now);
  const showEvents = eventsView && events !== null, eventsOffered = searchesPublicEvents();
  const clocks = user ? await clockLocale(user) : undefined;
  const phone: FreePhoneProps = { unified, apps: personalAppGates(), tab: "discover", signedIn: session !== null, name: session?.user.name, returnTo: showEvents ? "/discover?type=event" : discoverHref(filters.type),
    discover: { hrefs: { all: discoverHref(), community: discoverHref("community"), course: discoverHref("course"), product: discoverHref("product"), event: eventsOffered ? "/discover?type=event" : undefined }, active: showEvents ? "event" : filters.type ?? "all" }, create };
  const typed = filters.type ? [filters.type] : discoverTypes;
  const pages = unified && !limited && !showEvents ? Object.fromEntries(await Promise.all(typed.map(async (type) => [type,
    filters.type ? initial : await searchDiscover(getDb(), filtersToParams({ ...filters, type }), discoverRouteDeps(), user).catch(() => null)] as const))) : {};
  return <DiscoverFrame signedIn={session !== null} tab="discover" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)}
    mainClassName={`${unified ? "pt-4" : "pt-1"} pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="space-y-6">
      <h1 className="sr-only text-page-title font-semibold tracking-tight lg:not-sr-only lg:mb-6">{t("title")}</h1>
      {unified && <div className="lg:hidden"><DiscoverPhone filters={filters} pages={pages} events={events} eventSearch={showEvents ? eventSearch : undefined} eventsOffered={eventsOffered}
        now={now} clocks={clocks} signedIn={session !== null} savedKeys={savedKeys} failed={failed} /></div>}
      <div className={unified ? "max-lg:hidden" : undefined}>{showEvents
        ? <DiscoverEvents search={eventSearch} results={events} now={now} clocks={clocks} />
        : <DiscoverBrowser filters={filters} initial={initial} signedIn={session !== null} failed={failed} shelves={shelves} savedKeys={savedKeys} eventsHref={eventsOffered ? "/discover?type=event" : undefined}
          between={events && events.items.length > 0 && !hasAnyFilter(filters) ? <DiscoverEventShelf events={events.items} now={now} clocks={clocks} seeAll="/discover?type=event" /> : undefined} />}</div>
    </div>
  </DiscoverFrame>;
}
