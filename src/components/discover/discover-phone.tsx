/** Harvest-owned screen composition (missing-screens reference, Personal → Discover): the tables12 search InputGroup, the shared PhoneMoreSheet, ChipRow, HomeGroup and PhoneItemList with app tiles. No new kit code; notes in docs/ui-sources.md. */
"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Bookmark, BookmarkCheck, ChevronRight, Compass, Search, SlidersHorizontal, TriangleAlert, X } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { HomeGroup } from "@/components/home/home-group";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneItemList, type PhoneItem } from "@/components/phone-nav/phone-item-list";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { activeFilterCount, clearFilters, filtersToParams, languageName, listingPrice, publicHref, saveKey, type DiscoverFilters } from "@/lib/discover-ui";
import type { DiscoverType } from "@/lib/discover-taxonomy";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { ChipRow, type Chip } from "./discover-chips";
import type { DiscoverPage } from "./discover-browser";
import { SaveToggle, useSaveControl, type DiscoverRowItem } from "./discover-rows";
import { FilterPopover } from "./filter-popover";

/** A row of a section that is not a listing (a church, an open shift, an event): its own screen opens it. */
export type DiscoverExtraRow = { id: string; title: string; subtitle: string; href: string };
/** The sections outside the listings, each present only when this person can have it (`undefined` hides the chip and the section). */
export type DiscoverExtras = { churches?: DiscoverExtraRow[]; serving?: DiscoverExtraRow[]; events?: DiscoverExtraRow[] };
export type DiscoverSection = "churches" | "serving" | "events";

const listingApp: Record<DiscoverType, string> = { community: "communities", course: "learning", product: "resources" };
const sectionApp: Record<DiscoverSection, string> = { churches: "churches", serving: "serving", events: "events" };
/** Where "View all" opens each section's own screen. */
const sectionScreen: Partial<Record<DiscoverSection, string>> = { churches: "/account/churches", serving: "/account/serving" };
const onAll = 2;
/** The reference's group order: Churches, Serving, Courses, Events, Communities, then the store's products (the reference has none). */
const order = ["churches", "serving", "course", "events", "community", "product"] as const;

export function DiscoverPhone({ filters, section, pages, extras, signedIn, savedKeys, failed }: {
  filters: DiscoverFilters; section?: DiscoverSection; /** The first listing page of each type being shown. */ pages: Partial<Record<DiscoverType, DiscoverPage>>;
  extras: DiscoverExtras; signedIn: boolean; savedKeys: readonly string[]; failed: boolean }) {
  const t = useTranslations("DiscoverScreens"), router = useRouter(), [, start] = useTransition();
  const hrefFor = (to: DiscoverFilters, part?: DiscoverSection) => { const params = filtersToParams(to); if (part) params.set("section", part); return `/discover?${params}`.replace(/\?$/, ""); };
  const go = (to: DiscoverFilters) => start(() => router.replace(hrefFor(to, section), { scroll: false }));
  const signInHref = `/sign-in?next=${encodeURIComponent(hrefFor(filters, section))}`;
  const { control, failed: saveFailed } = useSaveControl(savedKeys, signedIn, signInHref);
  const [text, setText] = useState(filters.q ?? ""), [filtering, setFiltering] = useState(false), [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const fold = (id: string, open: boolean) => setFolded((now) => { const next = new Set(now); if (open) next.delete(id); else next.add(id); return next; });
  // Price, category, language and Saved only narrow listings, so the other sections step aside while one is on.
  const listingsOnly = activeFilterCount(filters) > 0 || !!filters.saved;
  const wanted = (filters.q ?? "").toLocaleLowerCase();
  const matching = (rows: DiscoverExtraRow[]) => rows.filter((row) => !wanted || `${row.title} ${row.subtitle}`.toLocaleLowerCase().includes(wanted));
  const extra = (id: DiscoverSection) => listingsOnly || filters.type ? undefined : extras[id];
  const chips = [
    { id: "all", label: t("types.all"), active: !filters.type && !section, href: hrefFor({ ...filters, type: undefined }) },
    ...order.flatMap((id): Chip[] => {
      if (id === "churches" || id === "serving" || id === "events") return extras[id] ? [{ id, label: t(`phone.sections.${id}`), active: section === id, href: hrefFor({ ...filters, type: undefined, category: undefined, language: undefined, free: undefined, saved: undefined }, id) }] : [];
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
  const groups = order.filter((id) => (filters.type ? id === filters.type : section ? id === section : true));
  const shown = groups.map((id) => {
    if (id === "churches" || id === "serving" || id === "events") {
      const rows = extra(id);
      if (!rows) return null;
      const all = matching(rows), list = section === id ? all : all.slice(0, onAll);
      if (!all.length && section !== id) return null;
      return <HomeGroup key={id} id={`discover-${id}`} title={t(`phone.sections.${id}`)} open={!folded.has(id)} onOpenChange={(open) => fold(id, open)}>
        {list.length === 0 ? <EmptyState icon={Compass} size="compact" title={t("phone.nothingHere")} />
          : <PhoneItemList flat label={t(`phone.sections.${id}`)} className="[&_[data-slot=item]]:px-0" items={list.map((row): PhoneItem => ({ id: row.id, icon: <AppTile app={phoneAppPresentation(sectionApp[id])} />, bareIcon: true,
            title: row.title, meta: row.subtitle, href: row.href, actions: <ChevronRight aria-hidden="true" className="text-muted-foreground size-4 rtl:rotate-180" />, data: { "data-discover-row": id } }))} />}
        {sectionScreen[id] && <Button asChild variant="secondary" className="my-2 h-12 w-full rounded-[13px] text-sm font-semibold"><Link href={sectionScreen[id]} prefetch={false}>{t(`phone.viewAll.${id as "churches" | "serving"}`)}</Link></Button>}
      </HomeGroup>;
    }
    const page = pages[id];
    if (!page || (!page.items.length && !filters.type)) return null;
    return <ListingGroup key={`${id}-${filtersToParams(filters)}`} type={id} page={page} filters={filters} limit={filters.type ? undefined : onAll} control={control}
      open={!folded.has(id)} onOpenChange={(open) => fold(id, open)} seeAll={filters.type ? undefined : hrefFor({ ...filters, type: id })} />;
  }).filter(Boolean);

  return <div className="space-y-3.5" data-discover-phone="">
    <div className="flex items-center gap-2">
      <form role="search" aria-label={t("searchLabel")} className="min-w-0 flex-1" onSubmit={(event) => { event.preventDefault(); go({ ...filters, q: text.trim() || undefined }); }}>
        <InputGroup className="h-11 rounded-[12px]">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" enterKeyHint="search" aria-label={t("searchLabel")} placeholder={t("phone.discoverPlaceholder")} value={text} maxLength={80} onChange={(event) => setText(event.target.value)} className="h-11 [&::-webkit-search-cancel-button]:hidden" />
          {text && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" className="size-11" aria-label={t("clearSearch")} onClick={() => { setText(""); go({ ...filters, q: undefined }); }}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
        </InputGroup>
      </form>
      <PhoneMoreSheet title={t("phone.options")} actions={actions} className="flex" />
    </div>
    <ChipRow label={t("typesLabel")} labelHidden chips={chips} className="mx-0 px-0" />
    {summary.length > 0 && <div className="flex min-h-11 items-center justify-between gap-3 text-xs text-muted-foreground" data-discover-summary="">
      <p className="min-w-0 truncate" aria-label={t("activeFilters")}>{summary.join(" · ")}</p>
      <Button type="button" variant="link" className="h-11 min-w-11 px-1 text-xs" onClick={() => go(clearFilters(filters))}>{t("phone.clear")}</Button>
    </div>}
    {saveFailed && <Alert variant="destructive" role="alert"><AlertDescription>{t("phone.saveFailed")}</AlertDescription></Alert>}
    {failed ? <EmptyState icon={TriangleAlert} title={t("failedTitle")} description={t("failedBody")} action={<Button asChild size="responsive"><Link href={hrefFor(filters, section)} prefetch={false}>{t("retry")}</Link></Button>} />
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
  const subtitle = (item: DiscoverRowItem) => type === "community" ? (item.memberCount ? t("members", { count: item.memberCount }) : item.summary ?? "")
    : listingPrice(item, t("free")) ?? t("paid");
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
      : <PhoneItemList flat label={title} className="[&_[data-slot=item]]:px-0" items={list.map((item): PhoneItem => ({ id: saveKey(item), bareIcon: true,
        // A listing with its own picture shows it in the tile's place.
        icon: item.coverUrl
          // eslint-disable-next-line @next/next/no-img-element -- a same-origin file route: no remote image and no optimizer
          ? <img src={item.coverUrl} alt="" loading="lazy" className="size-8 shrink-0 rounded-[9px] object-cover" {...(type === "community" ? { "data-community-picture": "" } : { "data-listing-cover": "" })} />
          : <AppTile app={phoneAppPresentation(listingApp[type])} />,
        title: item.name, meta: subtitle(item), href: publicHref(item), actions: <SaveToggle item={item} control={control} />, data: { "data-discover-row": type } }))} />}
    {seeAll && items.length > (limit ?? 0) && <Button asChild variant="secondary" className="my-2 h-12 w-full rounded-[13px] text-sm font-semibold"><Link href={seeAll} prefetch={false}>{t(`phone.viewAll.${type}`)}</Link></Button>}
    {!seeAll && more === "failed" && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("loadFailed")}<Button type="button" variant="outline" size="responsive" onClick={() => void loadMore()}>{t("retry")}</Button></AlertDescription></Alert>}
    {!seeAll && next && more !== "failed" && <Button type="button" variant="outline" size="responsive" className="my-2 w-full rounded-full" disabled={more === "loading"} onClick={() => void loadMore()}>{more === "loading" ? <><Spinner decorative />{t("loadingMore")}</> : t("loadMore")}</Button>}
  </HomeGroup>;
}
