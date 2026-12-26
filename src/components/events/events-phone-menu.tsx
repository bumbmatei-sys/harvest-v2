/** Harvest-owned: no kit code of its own. EventsFilterMenu (below) is the shared Button opening the shared DropdownMenu. The round More button is button-group15's PhoneRoundButton (approved 2026-12-01) opening the shared DropdownMenu, as the other phone lists' More menus (Ledger, Volunteers). Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CalendarClock, CalendarDays, CalendarRange, CalendarSync, Check, ChevronDown, Ellipsis, History, List, PencilLine, Rows3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { eventsFilters, type EventsFilter } from "@/lib/event-view";

const filterIcons = { upcoming: CalendarClock, drafts: PencilLine, past: History } as const;

/** Phones only: the event views (list, month, week, day) in the list header's More menu; desktop keeps its view switcher. */
export function EventsPhoneMenu({ base, month, date, filter }: { base: string; month: string; date: string; /** The unified phone's chosen list filter. */ filter?: EventsFilter }) {
  const t = useTranslations("Events");
  const views = [
    { id: "list", href: base, icon: List, label: t("list") },
    { id: "calendar", href: `${base}?view=calendar&month=${month}`, icon: CalendarDays, label: t("month") },
    { id: "week", href: `${base}?view=week&date=${date}`, icon: CalendarRange, label: t("week") },
    { id: "day", href: `${base}?view=day&date=${date}`, icon: Rows3, label: t("day") },
  ];
  return <><PhoneMoreSheet title={t("title")} actions={[
    ...eventsFilters.map((value) => ({ id: `filter-${value}`, label: t(`filters.${value}`), icon: filterIcons[value], href: `${base}?filter=${value}`, checked: filter === value })),
    ...views.map((view) => ({ id: view.id, label: view.label, icon: view.icon, href: view.href })),
  ]} /><DropdownMenu>
    <DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")} className="lg:hidden [[data-unified-phone]_&]:hidden" data-events-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52">
      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("viewLabel")}</DropdownMenuLabel>
      {views.map((view) => <DropdownMenuItem key={view.id} asChild className="min-h-11"><Link href={view.href} prefetch={false}><view.icon aria-hidden="true" />{view.label}</Link></DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu></>;
}

/**
 * Phones, community Events tab (Eden 21/24): the small "Upcoming" button with its menu (Upcoming, Past, then the month calendar), at the compact density.
 * The shared Button opening the shared DropdownMenu (dropdown-menu3, approved 2026-12-03); desktop keeps its view switcher.
 * M20: Calendar sync (`sync`) under a separator opens the account's private calendar link screen.
 */
export function EventsFilterMenu({ base, month, current, sync }: { base: string; month: string; current: "upcoming" | "past" | "calendar"; /** M20: the calendar sync screen. */ sync?: string }) {
  const t = useTranslations("Events");
  const items = [
    { id: "upcoming", href: base, label: t("filters.upcoming") },
    { id: "past", href: `${base}?filter=past`, label: t("filters.past") },
    { id: "calendar", href: `${base}?view=calendar&month=${month}`, label: t("month") },
  ] as const;
  const label = items.find((item) => item.id === current)?.label ?? items[0].label;
  return <div data-density="compact" className="lg:hidden">
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><Button variant="outline" size="responsive" className="rounded-full" aria-label={t("viewCurrent", { view: label })} data-events-filter="">{label}<ChevronDown aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={4} collisionPadding={8} className="w-max min-w-44 rounded-2xl p-1.5">
        {items.map((item) => <DropdownMenuItem key={item.id} asChild className="min-h-11 gap-3 rounded-xl px-3 text-sm">
          <Link href={item.href} prefetch={false} aria-current={item.id === current ? "page" : undefined}><Check aria-hidden="true" className={item.id === current ? "" : "invisible"} />{item.label}</Link>
        </DropdownMenuItem>)}
        {sync && <><DropdownMenuSeparator /><DropdownMenuItem asChild className="min-h-11 gap-3 rounded-xl px-3 text-sm">
          <Link href={sync} prefetch={false} data-events-sync=""><CalendarSync aria-hidden="true" />{t("calendarSync")}</Link>
        </DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}
