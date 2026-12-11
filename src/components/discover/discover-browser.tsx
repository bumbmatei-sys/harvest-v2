/** Derived from Shadcn UI Kit item product-list7 (premium), registry retrieved 2026-11-25, approved 2026-11-25 (Discover screens) Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Bookmark, BookmarkCheck, BookOpen, Compass, Gift, LayoutGrid, MessagesSquare, Package, Search, SearchX, Tag, TriangleAlert } from "lucide-react";
import type { DiscoverCard } from "@/server/discover/public";
import { discoverTypes, type DiscoverType } from "@/lib/discover-taxonomy";
import { clearFilters, filtersToParams, hasAnyFilter, languageName, listingPrice, saveKey, type DiscoverFilters } from "@/lib/discover-ui";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PillRow } from "@/components/phone-nav/page-pills";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { CatalogViewBar } from "./catalog-view-bar";
import { DiscoverShelf } from "./discover-shelf";
import { DiscoverItemBase } from "./item-href";
import { CommunityRows, ProductRows, SaveToggle, type DiscoverRowItem, type SaveControl } from "./discover-rows";
import { FilterPopover } from "./filter-popover";
import { ListingCard, type ListingCardItem } from "./listing-card";
import { QuickLook } from "./quick-look";
import { ReportListingDialog } from "./report-dialog";

export type DiscoverPage = { items: DiscoverCard[]; facets: Record<DiscoverType, number>; next: string | null };
/** The shelves above "All". The page fills them only on the plain browse view with enough listings (src/lib/discover-shelves.ts); an empty shelf is not shown. */
export type DiscoverShelves = { picks: DiscoverCard[]; personal: boolean; newest: DiscoverCard[]; free: DiscoverCard[] };
const noShelves: DiscoverShelves = { picks: [], personal: false, newest: [], free: [] };
const isCatalogBase = (base: string) => base === "/products" || base === "/courses";
const typeIcons = { all: LayoutGrid, community: MessagesSquare, course: BookOpen, product: Package } as const;
/** On "All" the phone shows this many communities above the courses and products (prototype `cards(true, { limit: 2 })`). */
const peopleOnAll = 2;

/**
 * The public Discover page (founder's Harvest Mobile prototype, personal `discover()`, 4 Dec 2026): one row with the search field, the round filter
 * button and the round Saved button; the active filters as one line with Clear; the type pills (from 1024px; on a phone they are the free app
 * dock's page pills, see free-phone-shell.tsx); then the results. On a phone the results are rows
 * ("Find your people", "Made for your growth"); from 1024px the card grid with the shelves. The page URL is the state (every change is a navigation
 * that the server answers), so a link, a reload and the back button all give the same results; "Load more" appends the next server page in place.
 */
export function DiscoverBrowser({ filters, initial, signedIn, failed, between, shelves = noShelves, savedKeys = [], base = "/discover", itemBase = null }: { filters: DiscoverFilters; initial: DiscoverPage; signedIn: boolean;
  failed: boolean; between?: React.ReactNode; shelves?: DiscoverShelves; savedKeys?: readonly string[];
  /**
   * The page this browser lives on. `/products` and `/courses` are the catalog pages: the same browser locked to one type, with Free and Paid pills, a sort select and a list or
   * grid switch. Any other base (the ministry's own Discover, `/workspaces/:id/discover`) is the full browser at that address.
   */
  base?: string;
  /** Inside the ministry app: courses and products open under this address so the ministry sidebar stays (see item-href.tsx). */ itemBase?: string | null }) {
  const t = useTranslations("DiscoverScreens"), router = useRouter(), [pending, start] = useTransition();
  const catalog = isCatalogBase(base), hrefFor = (to: DiscoverFilters) => `${base}?${filtersToParams(to)}`.replace(/\?$/, "");
  const go = (to: DiscoverFilters) => start(() => router.replace(hrefFor(to), { scroll: false }));
  const [saved, setSaved] = useState<ReadonlySet<string>>(() => new Set(savedKeys)), [saveError, setSaveError] = useState(false);
  const here = hrefFor(filters), signInHref = `/sign-in?next=${encodeURIComponent(here)}`;

  async function toggle(item: DiscoverRowItem) {
    const key = saveKey(item), on = !saved.has(key);
    const flip = (value: boolean) => setSaved((current) => { const next = new Set(current); if (value) next.add(key); else next.delete(key); return next; });
    flip(on); setSaveError(false);
    try {
      const response = await fetch("/api/discover/saves", { method: on ? "POST" : "DELETE", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ type: item.type, id: item.id }) });
      if (!response.ok) throw new Error("SAVE");
    } catch { flip(!on); setSaveError(true); }
  }
  const control: SaveControl = { saved, signedIn, signInHref, onToggle: (item) => void toggle(item) };
  const summary = [filters.saved ? t("phone.saved") : "", filters.free === undefined ? "" : filters.free ? t("free") : t("paid"),
    filters.category ? t(`categories.${filters.category}`) : "", filters.language ? languageName(filters.language) : ""].filter(Boolean);
  const savedLabel = filters.saved ? t("phone.showAll") : t("phone.showSaved");

  return <DiscoverItemBase base={itemBase}><div className="space-y-5 lg:space-y-8">
    <div className="space-y-3.5">
      <div className="flex items-center gap-2">
        <form role="search" aria-label={t("searchLabel")} action={base} method="get" className="min-w-0 flex-1">
          {Object.entries({ type: filters.type, category: filters.category, language: filters.language, free: filters.free === undefined ? undefined : filters.free ? "1" : "0",
            saved: filters.saved ? "1" : undefined, sort: filters.sort === "relevance" ? undefined : filters.sort })
            .filter((entry): entry is [string, string] => entry[1] !== undefined).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" />
            <Input key={filters.q ?? ""} name="q" type="search" enterKeyHint="search" defaultValue={filters.q ?? ""} maxLength={80} aria-label={t("searchLabel")} placeholder={t("phone.searchPlaceholder")}
              className="h-11 rounded-full bg-card ps-11 text-base shadow-soft! md:text-sm" />
          </div>
        </form>
        <FilterPopover filters={filters} onChange={go} active={filters.free !== undefined || !!filters.category || !!filters.language || filters.sort !== "relevance"} />
        {signedIn
          ? <PhoneRoundButton label={savedLabel} aria-pressed={!!filters.saved} data-discover-saved="" onClick={() => go({ ...filters, saved: filters.saved ? undefined : true })}>
            {filters.saved ? <BookmarkCheck aria-hidden="true" className="size-[18px]" /> : <Bookmark aria-hidden="true" className="size-[18px]" />}
          </PhoneRoundButton>
          : <PhoneRoundButton asChild label={t("phone.signInSaved")}>
            <Link href={`/sign-in?next=${encodeURIComponent(hrefFor({ ...filters, saved: true }))}`} prefetch={false}><Bookmark aria-hidden="true" className="size-[18px]" /></Link>
          </PhoneRoundButton>}
      </div>
      {summary.length > 0 && <div className="flex min-h-11 items-center justify-between gap-3 text-xs text-muted-foreground" data-discover-summary="">
        <p className="min-w-0 truncate" aria-label={t("activeFilters")}>{summary.join(" · ")}</p>
        <Button type="button" variant="link" className="h-11 min-w-11 px-1 text-xs" onClick={() => go(clearFilters(filters))}>{t("phone.clear")}</Button>
      </div>}
      {catalog
        ? <PillRow id={`catalog-${base}`} label={t("catalog.pillsLabel")} className="w-fit max-w-full max-lg:hidden" items={[
          { id: "all", href: hrefFor({ ...filters, free: undefined }), label: t("types.all"), icon: LayoutGrid, active: filters.free === undefined },
          { id: "free", href: hrefFor({ ...filters, free: true }), label: t("free"), icon: Gift, active: filters.free === true },
          { id: "paid", href: hrefFor({ ...filters, free: false }), label: t("paid"), icon: Tag, active: filters.free === false }]} />
        : <PillRow id="discover-types" label={t("typesLabel")} className="w-fit max-w-full max-lg:hidden" items={([undefined, ...discoverTypes] as const).map((type) => ({ id: type ?? "all", href: hrefFor({ ...filters, type }),
          label: t(`types.${type ?? "all"}`), icon: typeIcons[type ?? "all"], active: filters.type === type }))} />}
      {saveError && <Alert variant="destructive" role="alert"><AlertDescription>{t("phone.saveFailed")}</AlertDescription></Alert>}
    </div>

    {between}

    <div aria-busy={pending}>
      <Results key={filtersToParams(filters).toString()} filters={filters} initial={initial} signedIn={signedIn} failed={failed} shelves={shelves} control={control} base={base} onSort={(sort) => go({ ...filters, sort })} />
    </div>
  </div></DiscoverItemBase>;
}

/** The shelves and the results for one search. Keyed by the search, so a new search starts from the server's first page, while the controls above stay mounted. */
function Results({ filters, initial, signedIn, failed, shelves, control, base, onSort }: { filters: DiscoverFilters; initial: DiscoverPage; signedIn: boolean; failed: boolean; shelves: DiscoverShelves;
  control: SaveControl; base: string; onSort: (sort: DiscoverFilters["sort"]) => void }) {
  const t = useTranslations("DiscoverScreens");
  const [items, setItems] = useState<DiscoverRowItem[]>(initial.items), [next, setNext] = useState(initial.next), [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const [look, setLook] = useState<ListingCardItem | null>(null), [report, setReport] = useState<ListingCardItem | null>(null);
  const catalog = isCatalogBase(base), [view, setView] = useState<"grid" | "list">("grid");
  const here = `${base}?${filtersToParams(filters)}`.replace(/\?$/, "");
  const total = filters.type ? initial.facets[filters.type] : discoverTypes.reduce((sum, type) => sum + initial.facets[type], 0);
  const shelf = { onQuickLook: setLook, onReport: setReport };
  const people = items.filter((item) => item.type === "community"), growth = items.filter((item) => item.type !== "community");
  const shownPeople = filters.type ? people : people.slice(0, peopleOnAll);
  const growthTitle = filters.type === "course" ? t("types.course") : filters.type === "product" ? t("types.product") : t("phone.growth");
  // Desktop cards show the list price when Discover knows it.
  const card = (item: DiscoverRowItem): ListingCardItem => ({ ...item, price: item.free ? null : listingPrice(item, t("free")) });

  async function loadMore() {
    if (!next) return;
    setMore("loading");
    try {
      const response = await fetch(`/api/discover/listings?${filtersToParams(filters, next)}`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("LOAD");
      const page = (await response.json()) as DiscoverPage;
      setItems((current) => [...current, ...page.items.filter((item) => !current.some((existing) => existing.type === item.type && existing.id === item.id))]);
      setNext(page.next); setMore("idle");
    } catch { setMore("failed"); }
  }
  return <div className="space-y-10">
    {failed
      ? <EmptyState icon={TriangleAlert} title={t("failedTitle")} description={t("failedBody")} action={<Button asChild size="responsive"><Link href={here} prefetch={false}>{t("retry")}</Link></Button>} />
      : items.length === 0
        ? hasAnyFilter(filters)
          ? <EmptyState icon={SearchX} illustration="emptySearch" title={t("noResultsTitle")} description={t("noResultsBody")} action={<Button asChild variant="outline" size="responsive"><Link href={base} prefetch={false}>{t("resetFilters")}</Link></Button>} />
          : <EmptyState icon={Compass} title={t("emptyTitle")} description={t("emptyBody")} />
        : <>
          {/* Phone (prototype): rows, no shelves. On the catalog pages the count sits under the pills. */}
          <div className="space-y-6 lg:hidden" data-discover-phone="">
            {catalog && <p role="status" className="text-xs text-muted-foreground" data-catalog-count="">{t("resultCount", { count: total })}</p>}
            {shownPeople.length > 0 && <section aria-labelledby="discover-people" className="space-y-3">
              <h2 id="discover-people" className="text-sm font-normal text-muted-foreground">{filters.type === "community" ? t("types.community") : t("phone.people")}</h2>
              <CommunityRows items={shownPeople} control={control} />
            </section>}
            {growth.length > 0 && <section aria-labelledby="discover-growth" className="space-y-3">
              <h2 id="discover-growth" className={catalog ? "sr-only" : "text-sm font-normal text-muted-foreground"}>{growthTitle}</h2>
              <ProductRows items={growth} control={control} />
            </section>}
          </div>
          {/* From 1024px: the shelves and the card grid. */}
          <div className="hidden space-y-10 lg:block" data-discover-desktop="">
            {shelves.picks.length > 0 && <DiscoverShelf slot="discover-recommended" title={t("shelves.picks")} subtitle={shelves.personal ? t("shelves.picksPersonal") : t("shelves.picksBody")} items={shelves.picks} {...shelf} />}
            {shelves.newest.length > 0 && <DiscoverShelf slot="discover-newest" title={t("shelves.newest")} seeAll={`${base}?${filtersToParams({ ...filters, sort: "newest" })}`} items={shelves.newest} {...shelf} />}
            {shelves.free.length > 0 && <DiscoverShelf slot="discover-free" title={t("shelves.free")} seeAll={`${base}?${filtersToParams({ ...filters, free: true })}`} items={shelves.free} {...shelf} />}
            <section aria-labelledby="discover-all" className="space-y-4">
              <header className="flex items-baseline gap-3">
                <h2 id="discover-all" className="text-lg leading-tight font-semibold">{t("shelves.all")}</h2>
                <p role="status" className="text-sm text-muted-foreground">{t("resultCount", { count: total })}</p>
              </header>
              {catalog && <CatalogViewBar sort={filters.sort} onSort={onSort} view={view} onView={setView} />}
              {catalog && view === "list"
                ? <ProductRows items={items} control={control} />
                : <ul className="grid grid-cols-3 gap-6 md:gap-y-8 xl:grid-cols-4">
                {items.map((item) => <li key={saveKey(item)} className="relative min-w-0">
                  <ListingCard className="shadow-soft!" item={card(item)} onQuickLook={() => setLook(item)} onReport={() => setReport(item)} />
                  <div className="absolute top-2 right-[3.75rem] z-10 rounded-full bg-background/90 shadow-sm backdrop-blur-sm lg:top-3 lg:right-14 max-lg:[&_button,&_a]:size-11 lg:[&_button,&_a]:size-8">
                    <SaveToggle item={item} control={control} />
                  </div>
                </li>)}
              </ul>}
            </section>
          </div>
          {more === "failed" && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("loadFailed")}<Button type="button" variant="outline" size="responsive" onClick={() => void loadMore()}>{t("retry")}</Button></AlertDescription></Alert>}
          {next && more !== "failed" && <Button type="button" variant="outline" size="responsive" className="w-full rounded-full lg:w-auto" disabled={more === "loading"} onClick={() => void loadMore()}>{more === "loading" ? <><Spinner decorative />{t("loadingMore")}</> : t("loadMore")}</Button>}
        </>}
    <QuickLook item={look} onOpenChange={(open) => { if (!open) setLook(null); }} onReport={(item) => { setLook(null); setReport(item); }} />
    <ReportListingDialog item={report} signedIn={signedIn} returnTo={here} onOpenChange={(open) => { if (!open) setReport(null); }} />
  </div>;
}
