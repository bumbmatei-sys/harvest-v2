/** Harvest-owned screen composition (missing-screens reference, Personal → Discover): the tables12 search InputGroup, the shared PhoneMoreSheet, ChipRow, HomeGroup and PhoneItemList with app tiles. Courses, communities, products and events only. No new kit code; notes in docs/ui-sources.md. */
"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Bookmark, BookmarkCheck, Compass, Search, SlidersHorizontal, TriangleAlert, X } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { HomeGroup } from "@/components/home/home-group";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneItemList, type PhoneItem } from "@/components/phone-nav/phone-item-list";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { activeFilterCount, clearFilters, filtersToParams, languageName, listingPrice, publicHref, saveKey, type DiscoverFilters } from "@/lib/discover-ui";
import type { DiscoverType } from "@/lib/discover-taxonomy";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { ChipRow, type Chip } from "./discover-chips";
import { DiscoverEventList, discoverEventsLink } from "./discover-events";
import { DiscoverEventCards } from "./event-results";
import type { DiscoverEvent } from "@/lib/discover-events";
import type { EventSearch } from "@/server/discover/events";
import type { DiscoverPage } from "./discover-browser";
import { SaveToggle, useSaveControl, type DiscoverRowItem } from "./discover-rows";
import { FilterPopover } from "./filter-popover";

const listingApp: Record<DiscoverType, string> = { community: "communities", course: "learning", product: "resources" };
const onAll = 2;
const eventsHref = "/discover?type=event";
/**
 * The group and chip order (founder, 22 Dec 2026): Courses, Communities, Coaching, Products, Events. Coaching has no listing type yet, so it has no
 * chip or group; it takes its place here, after Communities, once there are real coaching listings.
 */
const order = ["course", "community", "product", "events"] as const;
/** Rows without lines inside a group, 60px apart (the title keeps a 44px tap band), starting at the heading's edge. */
const rows = "divide-y-0 [&_[data-slot=item-title]_a]:leading-6 [&_[data-slot=item]]:min-h-[60px] [&_[data-slot=item]]:px-0! [&_[data-slot=item]]:py-1.5 [&_[data-slot=item-media]]:size-8";
/** A bookmark is a 44px target around an 18px mark: pull it out so the mark ends where the other rows' arrows end. */
const saveEdge = "[&_[data-slot=item-actions]]:-me-[13px]";
const viewAll = "my-2 h-12 w-full rounded-[13px] border border-border bg-muted text-sm font-semibold";

export function DiscoverPhone({ filters, pages, events, eventSearch, eventsOffered, now, clocks, signedIn, savedKeys, failed }: {
  filters: DiscoverFilters; /** The first listing page of each type being shown. */ pages: Partial<Record<DiscoverType, DiscoverPage | null>>;
  /** Public events (the All view's few, or the Events view's page); null when they are not shown. */ events: { items: DiscoverEvent[]; next: string | null } | null;
  /** Set on the Events view. */ eventSearch?: EventSearch; eventsOffered: boolean; now: number; clocks?: string; signedIn: boolean; savedKeys: readonly string[]; failed: boolean }) {
  const t = useTranslations("DiscoverScreens"), router = useRouter(), [, start] = useTransition();
  const hrefFor = (to: DiscoverFilters) => `/discover?${filtersToParams(to)}`.replace(/\?$/, "");
  const go = (to: DiscoverFilters) => start(() => router.replace(hrefFor(to), { scroll: false }));
  const eventsView = !!eventSearch;
  const signInHref = `/sign-in?next=${encodeURIComponent(hrefFor(filters))}`;
  const { control, failed: saveFailed } = useSaveControl(savedKeys, signedIn, signInHref);
  const [text, setText] = useState((eventSearch ? eventSearch.q : filters.q) ?? ""), [filtering, setFiltering] = useState(false), [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const fold = (id: string, open: boolean) => setFolded((now) => { const next = new Set(now); if (open) next.delete(id); else next.add(id); return next; });
  const listingsOnly = activeFilterCount(filters) > 0 || !!filters.saved;
  const search = (q: string | undefined) => (eventSearch ? start(() => router.replace(discoverEventsLink({ q, when: eventSearch.when }), { scroll: false })) : go({ ...filters, q }));
  const chips = [
    { id: "all", label: t("types.all"), active: !filters.type && !eventsView, href: hrefFor({ ...filters, type: undefined }) },
    ...order.flatMap((id): Chip[] => {
      if (id === "events") return eventsOffered ? [{ id, label: t("types.event"), active: eventsView, href: eventsHref }] : [];
      return [{ id, label: t(`types.${id}`), active: filters.type === id, href: hrefFor({ ...filters, type: id }) }];
    }),
  ];
  const summary = [filters.saved ? t("phone.saved") : "", filters.free === undefined ? "" : filters.free ? t("free") : t("paid"),
    filters.category ? t(`categories.${filters.category}`) : "", filters.language ? languageName(filters.language) : ""].filter(Boolean);
  const actions = [
    { id: "filters", label: t("phone.filterButton"), icon: SlidersHorizontal, onSelect: () => setFiltering(true) },
    signedIn ? { id: "saved", label: filters.saved ? t("phone.showAll") : t("phone.showSaved"), icon: filters.saved ? BookmarkCheck : Bookmark, onSelect: () => go({ ...filters, saved: filters.saved ? undefined : true }), checked: !!filters.saved }
      : { id: "saved", label: t("phone.signInSaved"), icon: Bookmark, href: `/sign-in?next=${encodeURIComponent(hrefFor({ ...filters, saved: true }))}` },
  ];
  const groups = order.filter((id) => (filters.type ? id === filters.type : true));
  const failedGroup = (id: DiscoverType, title: string) => <HomeGroup key={id} id={`discover-${id}`} title={title} open={!folded.has(id)} onOpenChange={(open) => fold(id, open)}>
    <Alert variant="destructive" role="alert" data-discover-group-failed={id}><AlertDescription className="flex flex-wrap items-center gap-3">{t("phone.groupFailed")}
      <Button type="button" variant="outline" size="responsive" onClick={() => start(() => router.refresh())}>{t("retry")}</Button></AlertDescription></Alert>
  </HomeGroup>;
  const shown = groups.map((id) => {
    if (id === "events") {
      if (!events?.items.length) return null;
      return <HomeGroup key={id} id={`discover-${id}`} title={t("events.shelf")} open={!folded.has(id)} onOpenChange={(open) => fold(id, open)}>
        <DiscoverEventCards events={events.items.slice(0, onAll)} now={now} clocks={clocks} />
        {events.items.length > onAll && <Button asChild variant="secondary" className={viewAll}><Link href={filters.q ? discoverEventsLink({ q: filters.q, when: "upcoming" }) : eventsHref} prefetch={false}>{t("phone.viewAll.events")}</Link></Button>}
      </HomeGroup>;
    }
    const page = pages[id];
    // A kind that could not be read says so in its own group; it is never dropped as if it were empty.
    if (page === null) return failedGroup(id, t(`types.${id}`));
    if (!page || (!page.items.length && !filters.type)) return null;
    return <ListingGroup key={`${id}-${filtersToParams(filters)}`} type={id} page={page} filters={filters} limit={filters.type ? undefined : onAll} control={control}
      open={!folded.has(id)} onOpenChange={(open) => fold(id, open)} seeAll={filters.type ? undefined : hrefFor({ ...filters, type: id })} />;
  }).filter(Boolean);

  // The list screens' header (founder rule): the search and ••• share one band under the title, the chips sit under it.
  return <div className="space-y-3.5 [--phone-list-top:calc(env(safe-area-inset-top)+57px)]" data-discover-phone="" data-phone-shell="list" data-unified-phone="">
    <PhoneListHead className="min-w-0">
      <form {...phoneListSlot("lead")} role="search" aria-label={eventsView ? t("events.search") : t("searchLabel")} className="min-w-0" onSubmit={(event) => { event.preventDefault(); search(text.trim() || undefined); }}>
        <InputGroup className="h-11 rounded-[12px]">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" enterKeyHint="search" aria-label={eventsView ? t("events.search") : t("searchLabel")} placeholder={eventsView ? t("events.search") : t("phone.discoverPlaceholder")} value={text} maxLength={80} onChange={(event) => setText(event.target.value)} className="h-11 [&::-webkit-search-cancel-button]:hidden" />
          {text && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" className="size-11" aria-label={t("clearSearch")} onClick={() => { setText(""); search(undefined); }}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
        </InputGroup>
      </form>
      {!eventsView && <div {...phoneListSlot("actions")} className="flex"><PhoneMoreSheet title={t("phone.options")} actions={actions} /></div>}
      <div {...phoneListSlot("chips")} className="mb-0! min-w-0"><ChipRow label={t("typesLabel")} labelHidden chips={chips} className="mx-0 px-0" /></div>
    </PhoneListHead>
    {eventSearch && events && <DiscoverEventList search={eventSearch} results={events} now={now} clocks={clocks} />}
    {!eventsView && summary.length > 0 && <div className="flex min-h-11 items-center justify-between gap-3 text-xs text-muted-foreground" data-discover-summary="">
      <p className="min-w-0 truncate" aria-label={t("activeFilters")}>{summary.join(" · ")}</p>
      <Button type="button" variant="link" className="h-11 min-w-11 px-1 text-xs" onClick={() => go(clearFilters(filters))}>{t("phone.clear")}</Button>
    </div>}
    {saveFailed && <Alert variant="destructive" role="alert"><AlertDescription>{t("phone.saveFailed")}</AlertDescription></Alert>}
    {eventsView ? null : failed ? <EmptyState icon={TriangleAlert} title={t("failedTitle")} description={t("failedBody")} action={<Button asChild size="responsive"><Link href={hrefFor(filters)} prefetch={false}>{t("retry")}</Link></Button>} />
      : shown.length === 0 ? <EmptyState icon={Compass} title={t(filters.q || listingsOnly || filters.type ? "noResultsTitle" : "emptyTitle")} description={t(filters.q || listingsOnly || filters.type ? "noResultsBody" : "emptyBody")} />
      : <div>{shown}</div>}
    <FilterPopover filters={filters} onChange={go} openState={[filtering, setFiltering]} />
  </div>;
}

/** One listing group: up to two rows on All (the title opens the type), all rows with Load more when the type is chosen. */
function ListingGroup({ type, page, filters, limit, control, open, onOpenChange, seeAll }: { type: DiscoverType; page: DiscoverPage; filters: DiscoverFilters; limit?: number;
  control: ReturnType<typeof useSaveControl>["control"]; open: boolean; onOpenChange: (open: boolean) => void; seeAll?: string }) {
  const t = useTranslations("DiscoverScreens");
  const [items, setItems] = useState<DiscoverRowItem[]>(page.items), [next, setNext] = useState(page.next), [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const title = t(`types.${type}`), list = limit ? items.slice(0, limit) : items;
  // A course names its price only when it has one; a free one shows its summary (lesson counts wait for the listing to carry them).
  const subtitle = (item: DiscoverRowItem) => type === "community" ? (item.memberCount ? t("members", { count: item.memberCount }) : item.summary ?? "")
    : listingPrice(item, type === "course" ? item.summary ?? "" : t("free")) ?? t("paid");
  async function loadMore() {
    if (!next) return;
    setMore("loading");
    try {
      const response = await fetch(`/api/discover/listings?${filtersToParams({ ...filters, type }, next)}`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("LOAD");
      const found = (await response.json()) as DiscoverPage;
      setItems((current) => [...current, ...found.items.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setNext(found.next); setMore("idle");
    } catch { setMore("failed"); }
  }
  return <HomeGroup id={`discover-${type}`} title={title} open={open} onOpenChange={onOpenChange} action={undefined}>
    {list.length === 0 ? <EmptyState icon={Compass} size="compact" title={t("phone.nothingHere")} />
      : <PhoneItemList flat label={title} className={`${rows} ${saveEdge}`} items={list.map((item): PhoneItem => ({ id: saveKey(item), bareIcon: true,
        // A listing with its own picture shows it in the tile's place.
        icon: item.coverUrl
          // eslint-disable-next-line @next/next/no-img-element -- a same-origin file route: no remote image and no optimizer
          ? <img src={item.coverUrl} alt="" loading="lazy" className="size-8 shrink-0 rounded-[9px] object-cover" {...(type === "community" ? { "data-community-picture": "" } : { "data-listing-cover": "" })} />
          : <AppTile app={phoneAppPresentation(listingApp[type])} />,
        title: item.name, meta: subtitle(item), href: publicHref(item), actions: <SaveToggle item={item} control={control} />, data: { "data-discover-row": type } }))} />}
    {seeAll && items.length > (limit ?? 0) && <Button asChild variant="secondary" className={viewAll}><Link href={seeAll} prefetch={false}>{t(`phone.viewAll.${type}`)}</Link></Button>}
    {!seeAll && more === "failed" && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("loadFailed")}<Button type="button" variant="outline" size="responsive" onClick={() => void loadMore()}>{t("retry")}</Button></AlertDescription></Alert>}
    {!seeAll && next && more !== "failed" && <Button type="button" variant="outline" size="responsive" className="my-2 w-full rounded-full" disabled={more === "loading"} onClick={() => void loadMore()}>{more === "loading" ? <><Spinner decorative />{t("loadingMore")}</> : t("loadMore")}</Button>}
  </HomeGroup>;
}
