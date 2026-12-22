import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { communitiesEnabled } from "@/server/communities-mode";
import { loadDiscoverBrowse } from "@/server/discover/browse";
import { optionalSession } from "@/server/page-session";
import { getDb } from "@/db/client";
import { freeCreateOptions } from "@/server/free-create";
import { publicReadCharge } from "@/server/public-read-limit";
import { activeFilterCount, filtersToParams, parseFilters } from "@/lib/discover-ui";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { DiscoverBrowser } from "@/components/discover/discover-browser";
import { DiscoverPhone } from "@/components/discover/discover-phone";
import { discoverEventRows } from "@/server/discover/phone-sections";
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

// Unified Discover (communities, courses, products). Results come from the sanitized, approved listings only (the database function re-checks every rule); nothing is cached.
// While the unified gate is closed (production) the page is the communities-only one it has always been.
export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return communitiesEnabled() ? { title: (await getTranslations("Discover"))("title") } : {};
}

export default async function DiscoverPage(props: Props) {
  if (!communitiesEnabled()) notFound();
  // Shares the per-visitor Discover budget with the listing and search APIs; over it nothing is read.
  const limited = (await publicReadCharge(await headers(), "discover")).limited;
  if (!discoverGateOpen()) return <LegacyDiscover {...props} limited={limited} />;
  const query = await props.searchParams, filters = parseFilters(query), t = await getTranslations("DiscoverScreens");
  const session = await optionalSession().catch(() => null), user = session?.user.id ?? null;
  // Saved (signed in only): a visitor who opens a Saved link signs in first and comes back to it.
  if (filters.saved && !user) redirect(`/sign-in?next=${encodeURIComponent(`/discover?${filtersToParams(filters)}`)}`);
  const { initial, failed, savedKeys, shelves } = await loadDiscoverBrowse(filters, user, limited);
  const brand = (await getTranslations("Invitations"))("personalBrand");
  // Phone (Harvest Mobile free app, M2, founder 4 Dec 2026): the free app's top bar (profile, the Discover pill, app search) and its dock (the type
  // pills above the bottom tabs); no big title (the h1 stays for screen readers), the search row first. Desktop keeps the brand header.
  const discoverHref = (type?: typeof discoverTypes[number]) => `/discover?${filtersToParams({ ...filters, type })}`.replace(/\?$/, "");
  const create = user && unifiedNavEnabled() ? await freeCreateOptions(getDb(), user) : undefined;
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "discover", signedIn: session !== null, name: session?.user.name, returnTo: discoverHref(filters.type),
    discover: { hrefs: { all: discoverHref(), community: discoverHref("community"), course: discoverHref("course"), product: discoverHref("product") }, active: filters.type ?? "all" }, create };
  // Phones (missing-screens reference): grouped sections under their own search and chips; the browser below stays for wider screens.
  const unified = unifiedNavEnabled();
  // Price, category, language and Saved narrow listings only, so the Events section steps aside while one is on.
  const listingFilters = activeFilterCount(filters) > 0 || !!filters.saved;
  const section = !filters.type && !listingFilters && (query as { section?: string }).section === "events" ? "events" as const : undefined;
  const typed = filters.type ? [filters.type] : discoverTypes;
  const pages = unified && !limited && !section ? Object.fromEntries(await Promise.all(typed.map(async (type) => [type,
    filters.type ? initial : await searchDiscover(getDb(), filtersToParams({ ...filters, type }), discoverRouteDeps(), user).catch(() => ({ ...initial, items: [], next: null }))] as const))) : {};
  const events = unified && !limited && user && !filters.type && !listingFilters ? await discoverEventRows(getDb(), user, serverNow()) : undefined;
  return <DiscoverFrame signedIn={session !== null} tab="discover" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)}
    mainClassName={`${unified ? "pt-4" : "pt-1"} pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="space-y-6">
      <h1 className="sr-only text-page-title font-semibold tracking-tight lg:not-sr-only lg:mb-6">{t("title")}</h1>
      {unified && <div className="lg:hidden"><DiscoverPhone filters={filters} section={section} pages={pages} events={events} signedIn={session !== null} savedKeys={savedKeys} failed={failed} /></div>}
      <div className={unified ? "max-lg:hidden" : undefined}><DiscoverBrowser filters={filters} initial={initial} signedIn={session !== null} failed={failed} shelves={shelves} savedKeys={savedKeys} /></div>
    </div>
  </DiscoverFrame>;
}
