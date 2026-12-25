/** Harvest-owned composition of the shared PillRow, InputGroup, ChipRow, EmptyState and Button with EventCard; no new kit code. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpen, CalendarCheck, CalendarDays, LayoutGrid, Package, Search, TriangleAlert, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChipRow } from "@/components/discover/discover-chips";
import { DiscoverEventCards, DiscoverEventRows } from "@/components/discover/event-results";
import { EmptyState } from "@/components/empty-state";
import { PillRow } from "@/components/phone-nav/page-pills";
import { discoverOrder } from "@/lib/discover-taxonomy";
import { eventWindows, type DiscoverEventPage } from "@/lib/discover-events";
import type { EventSearch } from "@/server/discover/events";

export const discoverEventsLink = (search: { q?: string; when: string; after?: string | readonly string[] }) => {
  const params = new URLSearchParams({ type: "event" });
  if (search.q) params.set("q", search.q);
  if (search.when !== "upcoming") params.set("when", search.when);
  if (search.after) params.set("after", typeof search.after === "string" ? search.after : search.after.join("_"));
  return `/discover?${params}`;
};

/** The three date chips, the events and the next page: plain rows on a phone (as the rest of its Discover), cards on a wide screen. */
export function DiscoverEventList({ search, results, now, clocks, rows = false }: { search: EventSearch; results: DiscoverEventPage; now: number; clocks?: string; rows?: boolean }) {
  const t = useTranslations("DiscoverScreens"), e = useTranslations("DiscoverScreens.events");
  return <div className="space-y-3">
    {/* Wrapped: the chip row's own negative margins (its 44px tap room) would otherwise take the gap under it. */}
    <div><ChipRow label={e("when")} labelHidden className="compact-chips mx-0 px-0" chips={eventWindows.map((id) => ({ id, label: e(id), active: search.when === id, href: discoverEventsLink({ q: search.q, when: id }) }))} /></div>
    {results.failed
      ? <EmptyState icon={TriangleAlert} title={t("failedTitle")} description={t("failedBody")} action={<Button asChild size="responsive"><a href={discoverEventsLink(search)}>{t("retry")}</a></Button>} />
      : results.items.length === 0 ? <EmptyState illustration={search.q || search.when !== "upcoming" ? undefined : "emptyEvents"} icon={CalendarDays} title={search.q || search.when !== "upcoming" ? e("noMatch") : e("empty")} />
      : rows ? <DiscoverEventRows events={results.items} now={now} clocks={clocks} /> : <DiscoverEventCards events={results.items} now={now} clocks={clocks} />}
    {results.next && <Button asChild variant="outline" size="responsive" className="w-full rounded-full lg:w-auto"><Link href={discoverEventsLink({ q: search.q, when: search.when, after: results.next })} prefetch={false}>{e("more")}</Link></Button>}
  </div>;
}

/** Discover's Events view on a wide screen: the same search box as the rest of Discover, the type pills and the list. The address is the state, so it works without scripts. */
export function DiscoverEvents({ search, results, now, clocks }: { search: EventSearch; results: DiscoverEventPage; now: number; clocks?: string }) {
  const t = useTranslations("DiscoverScreens"), e = useTranslations("DiscoverScreens.events");
  const pill = { course: ["course", BookOpen], community: ["community", UsersRound], product: ["product", Package], events: ["event", CalendarCheck] } as const;
  const types = [["all", "/discover", LayoutGrid] as const, ...discoverOrder.map((id) => [pill[id][0], `/discover?type=${pill[id][0]}`, pill[id][1]] as const)];
  return <div className="space-y-3.5" data-discover-events-view="">
    <form action="/discover" method="get" role="search" className="min-w-0">
      <input type="hidden" name="type" value="event" />
      {search.when !== "upcoming" && <input type="hidden" name="when" value={search.when} />}
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" />
        <Input key={search.q ?? ""} name="q" type="search" enterKeyHint="search" defaultValue={search.q ?? ""} maxLength={80} aria-label={e("search")} placeholder={e("search")} className="h-11 rounded-full bg-card ps-11 text-base md:text-sm" />
      </div>
    </form>
    <PillRow id="discover-types" label={t("typesLabel")} className="w-fit max-w-full" items={types.map(([id, href, icon]) => ({ id, href, icon, label: t(`types.${id}`), active: id === "event" }))} />
    <DiscoverEventList search={search} results={results} now={now} clocks={clocks} />
  </div>;
}
