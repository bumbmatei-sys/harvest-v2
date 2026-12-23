/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/calendar/components/agenda-view.tsx; code written for Harvest, no kit code copied. */
"use client";
import { useRemembered } from "@/hooks/use-remembered";
import { usePhoneList } from "@/hooks/use-phone-list";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CalendarCheck, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { format } from "date-fns";
import { getAllEventsForDay, openingHour } from "@/lib/calendar-days";
import { useHydrated } from "@/hooks/use-hydrated";
import { EmptyState } from "@/components/empty-state";
import { ListSearch } from "@/components/list-search";
import { CardsEmptyState } from "@/components/cards-empty-state";
import { ChipRow } from "@/components/discover/discover-chips";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { Input } from "@/components/ui/input";
import { EventCard } from "@/components/events/event-card";
import { EventsPhoneRows } from "@/components/events/events-phone-rows";
import { MonthCalendar } from "@/components/events/month-calendar";
import { WeekView } from "@/components/calendar/week-view";
import { Button } from "@/components/ui/button";
import { joinParts } from "@/lib/social/join";
import { dateKey, eventsFilters, eventsViews, filterEvents, onePerSeries, type EventsFilter, formatLongDay, groupByDay, parseDate, shiftDays, toCalendarEvents, weekStart, weekTitle, type CalendarEvent, type EventItem, type EventsView, allEvents } from "@/lib/event-view";
import { cn } from "@/lib/utils";

export type { EventsView } from "@/lib/event-view";

/**
 * The Events tab body: upcoming list, month, week or day over the same events. The view, the month and the day are in the URL, so every view is server
 * rendered and shareable; choosing a day in the month only changes what is listed under the grid. Week and day use the shared week grid (Social and
 * Office Calendar use the same one), with each event at its own wall-clock time. `base` is the page, `detail` the detail route prefix.
 */
export function EventsBoard({ events: all, view, month, date, base, detail, now, manage = false, emptyAction, phone, clocks }: { /** The person's clock convention, where the page knows it. */ clocks?: string;
  events: EventItem[]; view: EventsView; month: string; date?: string; base: string; detail: string; now: number; manage?: boolean; emptyAction?: React.ReactNode;
  /** The ministry list on phones (Harvest Mobile M6): search, chips Upcoming / Drafts / Past and the count in the phone list header (PhoneListHead), and the
   * latest past events under an empty upcoming list (Eden 24). Desktop is unchanged. */
  phone?: { filter: EventsFilter | "all"; past: EventItem[]; /** Past only: the address that also loads the next older events. */ olderHref?: string; /** The community Events tab (Eden 24): this small menu in place of the search, chips and count. */ menu?: React.ReactNode };
}) {
  const t = useTranslations("Events"), locale = useLocale(), router = useRouter();
  const [selected, setSelected] = useState<Date | null>(null), hydrated = useHydrated();
  const day = parseDate(date, new Date(now)), [query, setQuery] = useRemembered<string>("search", "");
  const phoneList = usePhoneList(), unified = useUnifiedPhone(), [recent, setRecent] = useState(false);
  // "all" is the unified phone's alone: until it is known to be one (and on desktop) the list is the upcoming one.
  const filter = phone?.filter === "all" ? (unified ? "all" : "upcoming") : phone?.filter ?? "upcoming", needle = query.trim().toLowerCase(), pastEvents = phone?.past;
  const events = useMemo(() => {
    const listed = filter === "all" && view === "list" ? allEvents(all, pastEvents ?? [], now) : filterEvents(all, view === "list" && filter !== "all" ? filter : "upcoming", now);
    if (unified && recent) listed.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const found = listed.filter((event) => !needle || event.title.toLowerCase().includes(needle));
    // The ministry's plain list: one row per repeating event, at its next date. Past dates and the calendar views stay date by date.
    return view === "list" && manage && filter !== "past" ? onePerSeries(found) : found;
  }, [all, pastEvents, view, filter, now, needle, unified, recent, manage]);
  const href = (next: EventsView, value?: string) => next === "list" ? base : next === "calendar" ? `${base}?view=calendar&month=${value ?? month}` : `${base}?view=${next}&date=${value ?? dateKey(day)}`;
  const calendarEvents = useMemo(() => toCalendarEvents(events, now), [events, now]);
  const [year, monthIndex] = month.split("-").map(Number);
  const currentDate = new Date(year, monthIndex - 1, 1);
  const onDay = new Set(selected ? getAllEventsForDay(calendarEvents, selected).map((event) => event.id) : []);
  const dayList = events.filter((event) => onDay.has(event.id));
  const card = (event: EventItem) => <li key={event.id}><EventCard event={event} href={`${detail}/${event.id}`} now={now} manage={manage} clocks={clocks} wide />
    {manage && view === "list" && filter !== "past" && event.series && <p className="mt-1 text-xs text-muted-foreground" data-series-summary="">
      {joinParts([t("repeat.short", { frequency: event.series.frequency }), t("repeat.count", { count: event.series.dates })])}</p>}</li>;
  const switcher = <ChipRow label={t("viewLabel")} labelHidden className={cn("mx-0 px-0", phone && "phone-list:hidden")}
    chips={eventsViews.map((item) => ({ id: item, label: t(item === "calendar" ? "month" : item), active: view === item, href: href(item) }))} />;
  // Phone list header places (PhoneListHead): the search with the page's + and More, the chips, then the count line.
  const phoneHead = phone?.menu ? <div {...phoneListFlat} className="hidden phone-list:contents"><div {...phoneListSlot("lead")}>{phone.menu}</div></div> : phone && <div {...phoneListFlat} className="hidden phone-list:contents" data-density="compact">
    <div {...phoneListSlot("lead")} className="relative"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("searchPlaceholder")} className="min-h-11 rounded-[12px] border-border bg-card ps-9 dark:bg-card" /></div>
    {view === "list" && <div {...phoneListSlot("chips")}><ChipRow label={t("filtersLabel")} labelHidden className="mx-0 px-0"
      chips={unified ? [
        { id: "all", label: t("all"), active: filter === "all" && !recent, onSelect: () => { setRecent(false); if (filter !== "all") router.push(base); } },
        { id: "recent", label: t("recent"), active: recent, onSelect: () => setRecent(true) },
        // The filter picked from •••, so it is visible; All clears it.
        ...(filter === "all" ? [] : [{ id: filter, label: t(`filters.${filter}`), active: true, removable: true, onSelect: () => router.push(base) }]),
      ] : eventsFilters.map((value) => ({ id: value, label: t(`filters.${value}`), active: filter === value, href: value === "upcoming" ? base : `${base}?filter=${value}` }))} /></div>}
    {view === "list" && <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground"><span className="[[data-unified-phone]_&]:sr-only">{t("phoneCount", { count: events.length })}</span></p>}
  </div>;
  // Eden 24: no events coming up shows the calendar cards, then the latest past events.
  // The next three months' short names on the cards (distinct labels: the shared state keys its cards by label).
  const monthLabel = (ahead: number) => { const at = new Date(now); return new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + ahead, 1))).toUpperCase(); };
  const useUnifiedRows = Boolean(unified && phone && !phone.menu);
  const pastSlice = phone ? filterEvents(phone.past, "past", now).slice(0, 5) : [];
  const phoneEmpty = <div className="space-y-6" data-events-phone-empty="">
    {/* The month cards are Calendar's drawing for nothing coming up; a search or a filter that finds nothing shows the tile. */}
    {needle || filter === "drafts" || filter === "past" ? <EmptyState icon={needle ? Search : CalendarDays} title={t(needle ? "noMatch" : filter === "drafts" ? "emptyDrafts" : "emptyPast")}
      action={needle ? <Button type="button" variant="outline" className="min-h-11" onClick={() => setQuery("")}>{t("clearSearch")}</Button> : undefined} />
      : <CardsEmptyState title={t("emptyComing")} action={emptyAction}
      cards={[{ icon: CalendarDays, label: monthLabel(0), badge: "bg-accent-rose-soft text-accent-rose" }, { icon: CalendarPlus, label: monthLabel(1), badge: "bg-accent-rose-soft text-accent-rose" }, { icon: CalendarCheck, label: monthLabel(2), badge: "bg-accent-rose-soft text-accent-rose" }]} />}
    {filter === "upcoming" && !needle && pastSlice.length > 0 && <section aria-labelledby="past-events" className="space-y-2">
      <h2 id="past-events" className="text-sm font-medium text-muted-foreground">{t("pastEvents")}</h2>
      {useUnifiedRows
        ? <EventsPhoneRows events={pastSlice} detail={detail} now={now} label={t("pastEvents")} />
        : <ul className="space-y-2">{pastSlice.map(card)}</ul>}</section>}
  </div>;
  const days = filter === "past" ? groupByDay(events).reverse() : groupByDay(events);
  const time = (value: Date) => new Intl.DateTimeFormat(clocks ?? locale, { hour: "numeric", minute: "2-digit" }).format(value);
  const line = (event: CalendarEvent, isOverlapLead = false) => <>
    <span className={cn("truncate font-medium", event.status === "cancelled" && "line-through")}>{event.title}</span>
    <span className={cn("truncate text-muted-foreground", isOverlapLead && "max-sm:sr-only")}>{time(event.start)}</span>
  </>;
  const grid = () => {
    const first = view === "week" ? weekStart(day) : day, step = view === "week" ? 7 : 1;
    const title = view === "week" ? weekTitle(first, shiftDays(first, 6), locale, hydrated)
      : new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(first);
    return <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="icon" className="size-11 lg:size-9"><Link href={href(view, dateKey(shiftDays(first, -step)))} prefetch={false} aria-label={t(view === "week" ? "previousWeek" : "previousDay")}><ChevronLeft aria-hidden="true" /></Link></Button>
        <Button asChild variant="outline" size="icon" className="size-11 lg:size-9"><Link href={href(view, dateKey(shiftDays(first, step)))} prefetch={false} aria-label={t(view === "week" ? "nextWeek" : "nextDay")}><ChevronRight aria-hidden="true" /></Link></Button>
        <Button asChild variant="outline" className="min-h-11 lg:min-h-9"><Link href={href(view, dateKey(new Date(now)))} prefetch={false}>{t("today")}</Link></Button>
        <h2 className="min-w-0 text-base font-semibold" aria-live="polite">{title}</h2>
      </div>
      <div className="overflow-hidden rounded-xl border bg-card"><div tabIndex={0} role="region" aria-label={t(view === "week" ? "weekGrid" : "dayGrid")} className="max-h-[42rem] overflow-y-auto outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <WeekView mode={view === "day" ? "day" : "week"} currentDate={first} events={calendarEvents} openAt={openingHour(calendarEvents, first, shiftDays(first, step))} label={t(view === "week" ? "weekGrid" : "dayGrid")} zoneLabel={t("eventTime")}
          renderChip={line} onEventSelect={(event) => router.push(`${detail}/${event.id}`)} allDay={{ label: t("allDay"), render: (event) => <span className="truncate">{event.title}</span> }}
          overlap={{ moreLabel: (count) => t("moreAtTime", { count }), moreText: (count) => `+${count}`, title: t("sameTime"), renderRow: (event) => <span className="flex min-w-0 flex-col">{line(event)}</span> }} />
      </div></div>
      {events.length === 0 && <p className="text-sm text-muted-foreground">{t(view === "week" ? "emptyWeek" : "emptyDay")}</p>}
    </div>;
  };
  // Desktop: the phone's search and Upcoming / Drafts / Past, with the same words, on one row (the views stay above it).
  const listFilters = phone && !phone.menu && view === "list" && <div className="flex flex-wrap items-center gap-3 max-lg:hidden" data-events-desktop-filters="">
    <ChipRow label={t("filtersLabel")} labelHidden className="mx-0 px-0" chips={eventsFilters.map((value) => ({ id: value, label: t(`filters.${value}`), active: filter === value || (filter === "all" && value === "upcoming"), href: value === "upcoming" ? base : `${base}?filter=${value}` }))} />
    <ListSearch className="ms-auto w-72" value={query} onChange={setQuery} label={t("search")} placeholder={t("searchPlaceholder")} />
  </div>;
  // A search that finds nothing says so, whatever the filter: "no drafts" would be wrong while there are some.
  const noneOfFilter = needle ? "noMatch" : filter === "drafts" ? "emptyDrafts" : filter === "past" ? "emptyPast" : null;
  const clearSearch = needle ? <Button type="button" variant="outline" className="min-h-11" onClick={() => setQuery("")}>{t("clearSearch")}</Button> : undefined;
  const desktopEmpty = noneOfFilter ? <EmptyState illustration="emptyEvents" solid title={t(noneOfFilter)} action={clearSearch} />
    : <EmptyState illustration="emptyEvents" solid title={t(manage ? "emptyManage" : "emptyUpcoming")} description={t("emptyListHint")} action={emptyAction} />;
  return <div {...(phone ? phoneListFlat : {})} className="min-w-0 space-y-4">
    {phoneHead}
    {switcher}
    {listFilters}
    {view === "list" ? (events.length === 0
      ? phone ? (phoneList ? <div className="hidden phone-list:block">{phoneEmpty}</div>
        : <div className="phone-list:hidden">{desktopEmpty}</div>)
        : desktopEmpty
      : useUnifiedRows ? <EventsPhoneRows events={events} detail={detail} now={now} label={t("title")} />
      : <div className="space-y-6">{days.map((group) => <section key={group.key} aria-labelledby={`day-${group.key}`} className="space-y-2">
          <h2 id={`day-${group.key}`} className="text-sm font-medium text-muted-foreground">{formatLongDay(group.events[0].startsAt, group.events[0].timeZone, locale)}</h2>
          <ul className="space-y-2">{group.events.map(card)}</ul></section>)}</div>)
      : view === "calendar" ? <div className="space-y-4">
        <MonthCalendar currentDate={currentDate} events={calendarEvents} selectedDay={selected} onDaySelect={setSelected}
          monthHref={(m) => href("calendar", m)} />
        <section aria-live="polite" aria-labelledby="selected-day" className="space-y-2">
          <h2 id="selected-day" className="text-sm font-medium text-muted-foreground">{selected ? format(selected, "EEEE, MMMM d") : t("selectDay")}</h2>
          {selected && (dayList.length === 0 ? <p className="text-sm text-muted-foreground">{t("emptyDay")}</p> : <ul className="space-y-2">{dayList.map(card)}</ul>)}
        </section>
      </div> : grid()}
    {view === "list" && filter === "past" && phone?.olderHref && <Button asChild variant="outline" className="min-h-11 w-full lg:w-auto">
      <Link href={phone.olderHref} scroll={false} data-events-older="">{t("loadOlder")}</Link></Button>}
  </div>;
}

