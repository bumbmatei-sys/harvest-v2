import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { freeCreateOptions } from "@/server/free-create";
import { communitiesEnabled } from "@/server/communities-mode";
import { discoverGateOpen, discoverRouteDeps } from "@/server/discover/gate";
import { recommendDiscover, searchDiscover } from "@/server/discover/public";
import { listDiscoverSaveKeys } from "@/server/discover/saves";
import { optionalSession } from "@/server/page-session";
import { discoverScope, publicReadCharge } from "@/server/public-read-limit";
import { filtersToParams, parseFilters } from "@/lib/discover-ui";
import { changedThisWeek, fillShelf, freeShelfUseful, shelfSize, shelvesAllowed } from "@/lib/discover-shelves";
import type { DiscoverType } from "@/lib/discover-taxonomy";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { DiscoverBrowser, type DiscoverPage, type DiscoverShelves } from "@/components/discover/discover-browser";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";

type Kind = Extract<DiscoverType, "course" | "product">;
const bases = { course: "/courses", product: "/products" } as const;
type Search = Record<string, string | string[] | undefined>;

/**
 * The public catalog pages (`/courses`, `/products`): the Discover browser locked to one type, on the same sanitized, approved listings (the database function
 * re-checks every rule; nothing is cached) and the same gate. Phone: the free app's top bar and dock, no visible title (the h1 stays for screen readers), the search
 * row, then the pills, the count and the rows. Desktop: the shelves, then the grid with the sort select and the list or grid switch.
 */
export async function CatalogBrowsePage({ kind, searchParams }: { kind: Kind; searchParams: Promise<Search> }) {
  if (!communitiesEnabled() || !discoverGateOpen()) notFound();
  const base = bases[kind], limited = (await publicReadCharge(await headers(), discoverScope(await searchParams))).limited;
  // The page's type is fixed by its address; a `type` in the link is ignored.
  const filters = { ...parseFilters(await searchParams), type: kind }, t = await getTranslations("DiscoverScreens");
  const session = await optionalSession().catch(() => null), user = session?.user.id ?? null;
  if (filters.saved && !user) redirect(`/sign-in?next=${encodeURIComponent(`${base}?${filtersToParams(filters)}`)}`);
  let initial: DiscoverPage = { items: [], facets: { community: 0, course: 0, product: 0 }, next: null }, failed = limited;
  if (!limited) try { initial = await searchDiscover(getDb(), filtersToParams(filters), discoverRouteDeps(), user); } catch { failed = true; }
  const savedKeys = user && !limited ? await listDiscoverSaveKeys(getDb(), user, discoverRouteDeps()).catch(() => []) : [];
  let shelves: DiscoverShelves = { picks: [], personal: false, newest: [], free: [] };
  const total = initial.facets[kind];
  if (!limited && !failed && shelvesAllowed(filters, total)) {
    const db = getDb(), deps = discoverRouteDeps();
    const [picks, newest, free] = await Promise.all([
      recommendDiscover(db, user, kind, deps, shelfSize).catch(() => null),
      searchDiscover(db, filtersToParams({ ...filters, sort: "newest" }), deps).catch(() => null),
      searchDiscover(db, filtersToParams({ ...filters, free: true }), deps).catch(() => null),
    ]);
    shelves = { picks: fillShelf(picks?.items ?? []), personal: picks?.personal ?? false, newest: fillShelf(changedThisWeek(newest?.items ?? [])),
      free: free && freeShelfUseful(free.facets[kind], total) ? fillShelf(free.items) : [] };
  }
  const brand = (await getTranslations("Invitations"))("personalBrand");
  // The free app's dock keeps its type pills; here they open the type's own pages (Courses and Products) and Discover for the rest.
  const pill = (type?: DiscoverType) => type === "course" ? "/courses" : type === "product" ? "/products" : `/discover${type ? `?type=${type}` : ""}`;
  const create = user && unifiedNavEnabled() ? await freeCreateOptions(getDb(), user) : undefined;
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "discover", signedIn: session !== null, name: session?.user.name, returnTo: `${base}?${filtersToParams(filters)}`.replace(/\?$/, ""),
    discover: { hrefs: { all: pill(), community: pill("community"), course: pill("course"), product: pill("product") }, active: kind }, create };
  return <DiscoverFrame signedIn={session !== null} tab="discover" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)}
    mainClassName={`pt-4 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="space-y-6">
      <h1 className="sr-only text-page-title font-semibold tracking-tight lg:not-sr-only lg:mb-6">{t(`types.${kind}`)}</h1>
      <DiscoverBrowser base={base} filters={filters} initial={initial} signedIn={session !== null} failed={failed} shelves={shelves} savedKeys={savedKeys} />
    </div>
  </DiscoverFrame>;
}
