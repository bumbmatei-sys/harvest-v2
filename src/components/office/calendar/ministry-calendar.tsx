/** Composition only, no new kit code: the shared derived MonthCalendar and WeekView, the Office calendar's toolbar pattern, shadcn Button, ToggleGroup and DropdownMenu. */
"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { addDays, addMinutes, addMonths, addWeeks, endOfDay, startOfDay, startOfMonth, startOfWeek } from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight, Ellipsis, ListChecks, Plus, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/empty-state";
import { CalendarMonthBar } from "@/components/calendar/calendar-month-bar";
import { CalendarWeekStrip } from "@/components/calendar/calendar-week-strip";
import { MonthCalendar } from "@/components/events/month-calendar";
import { WeekView } from "@/components/calendar/week-view";
import { dayKey, wallClock, type CalendarEvent } from "@/lib/event-view";
import { socialApi, type PlannerItem } from "@/lib/social/api";
import { cn } from "@/lib/utils";
import { getAllEventsForDay } from "@/lib/calendar-days";
import { overlayStatuses, plannerHref } from "@/lib/office/calendar";
import type { CalendarEntry } from "@/server/ministry-calendar";

type Kind = "event" | "task" | "post";
type Item = CalendarEntry | { id: string; kind: "post"; title: string; start: string; end: null; allDay: false; href: string; draft: false };
/** The most planner pages read for one window (100 posts each). */
const pageCap = 10;
const icons = { event: CalendarDays, task: ListChecks, post: Send } as const;
// The one app-colour map (events gold, tasks violet, social posts fuchsia), as a tint on the card and a coloured mark beside the foreground text.
const tints = { event: "bg-[color-mix(in_srgb,var(--hv-tile-gold)_20%,var(--card))]", task: "bg-[color-mix(in_srgb,var(--hv-tile-violet)_20%,var(--card))]", post: "bg-[color-mix(in_srgb,var(--hv-tile-fuchsia)_20%,var(--card))]" } as const;
const marks = { event: "text-[var(--hv-tile-gold)]", task: "text-[var(--hv-tile-violet)]", post: "text-[var(--hv-tile-fuchsia)]" } as const;
// The chosen filter or view, clear in both themes; hover stays the toggle's own muted fill.
const choice = "px-3";

export function MinistryCalendar({ tenantId, entries, truncated, timeZone, view, day, from, to, posts, addEventHref }: {
  tenantId: string; entries: readonly CalendarEntry[]; /** The server read hit a limit. */ truncated: boolean; timeZone: string; view: "month" | "week"; /** The chosen day, YYYY-MM-DD. */ day: string; from: string; to: string;
  /** Scheduled posts are read only while the person may use the planner. */ posts: boolean; addEventHref: string | null;
}) {
  const t = useTranslations("MinistryCalendar"), locale = useLocale(), router = useRouter(), pathname = usePathname();
  const [kind, setKind] = useState<"all" | Kind>("all"), [scheduled, setScheduled] = useState<Item[]>([]), [postsFailed, setPostsFailed] = useState(false), [postsCut, setPostsCut] = useState(false);
  const date = useMemo(() => new Date(`${day}T00:00:00`), [day]);
  useEffect(() => {
    if (!posts) return;
    const controller = new AbortController();
    // Every page of the planner for the window, up to a bound; a post on a page edge is kept once.
    void (async () => {
      const found = new Map<string, PlannerItem>();
      let cursor: string | null = null, pages = 0;
      do {
        const page: Awaited<ReturnType<ReturnType<typeof socialApi>["planner"]>> = await socialApi(tenantId).planner({ from, to, timezone: timeZone, limit: "100", ...(cursor ? { cursor } : {}) }, controller.signal);
        for (const item of Object.values(page.days).flat()) found.set(item.id, item);
        cursor = page.nextCursor;
      } while (cursor && ++pages < pageCap);
      setPostsFailed(false); setPostsCut(cursor !== null);
      setScheduled([...found.values()].filter((item) => overlayStatuses.has(item.status) && item.platform !== null)
        .map((item) => ({ id: item.id, kind: "post", title: item.summary.trim().slice(0, 60), start: item.at, end: null, allDay: false, href: plannerHref(tenantId, item), draft: false })));
    })().catch(() => { if (!controller.signal.aborted) setPostsFailed(true); });
    return () => controller.abort();
  }, [tenantId, posts, from, to, timeZone]);

  const items = useMemo(() => [...entries, ...scheduled].filter((item) => kind === "all" || item.kind === kind), [entries, scheduled, kind]);
  const byKey = useMemo(() => new Map(items.map((item) => [`${item.kind}:${item.id}`, item])), [items]);
  const list = useMemo<CalendarEvent[]>(() => items.map((item) => {
    const start = item.allDay ? startOfDay(new Date(`${item.start}T00:00:00`)) : wallClock(item.start, timeZone);
    const end = item.allDay ? endOfDay(start) : item.end ? wallClock(item.end, timeZone) : new Date(Math.min(addMinutes(start, 60).getTime(), endOfDay(start).getTime()));
    return { id: `${item.kind}:${item.id}`, title: item.title, start, end, allDay: item.allDay, status: item.draft ? "draft" as const : "published" as const, ended: false };
  }).sort((a, b) => a.start.getTime() - b.start.getTime()), [items, timeZone]);

  const go = (next: { view?: "month" | "week"; date?: Date }) => {
    const query = new URLSearchParams({ show: next.view ?? view, date: dayKey((next.date ?? date).toISOString(), Intl.DateTimeFormat().resolvedOptions().timeZone) });
    router.replace(`${pathname}?${query}`, { scroll: false });
  };
  const step = (by: 1 | -1) => go({ date: view === "month" ? addMonths(startOfMonth(date), by) : addWeeks(date, by) });
  const weekStart = startOfWeek(date, { weekStartsOn: 1 });
  const title = view === "month" ? new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(date)
    : `${new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(weekStart)} – ${new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric" }).format(addDays(weekStart, 6))}`;
  const time = (event: CalendarEvent) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(event.start);
  const marked = (event: CalendarEvent, className: string) => { const item = byKey.get(event.id); if (!item) return null; const Icon = icons[item.kind];
    return <span data-kind={item.kind} className={cn("flex min-w-0 items-center gap-1.5 rounded", tints[item.kind], className)}><Icon aria-hidden="true" className={cn("size-3 shrink-0", marks[item.kind])} /><span className="truncate">{event.allDay ? "" : `${time(event)} `}{event.title || t("untitled")}</span></span>; };
  // In the month the tint fills the grid's own chip; the all-day row of the week has its own button around it.
  const chip = (event: CalendarEvent) => marked(event, "-mx-2 h-full w-[calc(100%+1rem)] px-2");
  const allDayChip = (event: CalendarEvent) => marked(event, "flex-1 self-stretch px-1");
  // A week block has room: the time on its own line, the title over up to three, on the same tint as the month's entries in both themes.
  const block = (event: CalendarEvent) => { const item = byKey.get(event.id); if (!item) return null; const Icon = icons[item.kind];
    return <span data-kind={item.kind} className={cn("-m-1 flex flex-1 flex-col gap-0.5 overflow-hidden p-1", tints[item.kind])}><span className="flex items-center gap-1.5"><Icon aria-hidden="true" className={cn("size-3 shrink-0", marks[item.kind])} />{time(event)}</span>
      <span className="line-clamp-2 break-words font-medium">{event.title || t("untitled")}</span></span>; };
  const open = (event: CalendarEvent) => { const item = byKey.get(event.id); if (item) router.push(item.href); };
  const rowFor = (event: CalendarEvent) => { const item = byKey.get(event.id); if (!item) return null; const Icon = icons[item.kind];
    return <Link key={event.id} href={item.href} prefetch={false} className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm outline-none hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <Icon aria-hidden="true" className={cn("size-4 shrink-0", marks[item.kind])} /><span className="min-w-0 flex-1 truncate">{item.draft ? t("draftTitle", { title: event.title }) : event.title || t("untitled")}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{event.allDay ? t("allDay") : time(event)}</span></Link>; };
  // The grid's own rule, so an event of several days is listed on each of them.
  const dayList = getAllEventsForDay(list, date);
  const kinds = ["all", "event", "task", ...(posts ? ["post" as const] : [])] as const;
  const phoneWeekDays = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekStart, i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return {
      key,
      ariaLabel: new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric" }).format(d),
      weekday: new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(d),
      dayNumber: d.getDate(),
      hasItems: getAllEventsForDay(list, d).length > 0,
      selected: key === day,
    };
  });
  const phoneMonthHeading = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(date);

  return <div className="space-y-4" data-ministry-calendar="" data-view={view}>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <div className="flex items-center gap-2">
        <DropdownMenu><DropdownMenuTrigger asChild><Button type="button"><Plus aria-hidden="true" />{t("new")}</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            {addEventHref && <DropdownMenuItem asChild className="min-h-11"><Link href={addEventHref}><CalendarDays aria-hidden="true" />{t("event")}</Link></DropdownMenuItem>}
            <DropdownMenuItem asChild className="min-h-11"><Link href={`/workspaces/${tenantId}/crm/tasks?create=task`}><ListChecks aria-hidden="true" />{t("task")}</Link></DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu>
        <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon" aria-label={t("more")}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem asChild className="min-h-11"><Link href={`${pathname}?connect=1`}>{t("connect")}</Link></DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu>
      </div>
    </header>
    {/* Phone: matches Personal Calendar with shared month bar and 7-day strip. */}
    <div className="space-y-3 lg:hidden">
      <CalendarMonthBar
        heading={phoneMonthHeading}
        previousLabel={t("previous.week")}
        todayLabel={t("today")}
        nextLabel={t("next.week")}
        onPrevious={() => go({ date: addWeeks(date, -1) })}
        onToday={() => go({ date: new Date() })}
        onNext={() => go({ date: addWeeks(date, 1) })}
      />
      <CalendarWeekStrip
        label={t("week")}
        days={phoneWeekDays}
        onSelect={(key) => go({ date: new Date(`${key}T00:00:00`) })}
      />
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup type="single" variant="outline" value={kind} onValueChange={(value) => { if (value) setKind(value as "all" | Kind); }} aria-label={t("filter")}>
          {kinds.map((value) => <ToggleGroupItem key={value} value={value} className={choice}>{t(`kinds.${value}`)}</ToggleGroupItem>)}
        </ToggleGroup>
        <ToggleGroup type="single" variant="outline" value={view} onValueChange={(value) => { if (value) go({ view: value as "month" | "week" }); }} aria-label={t("view")}>
          <ToggleGroupItem value="month" className={choice}>{t("month")}</ToggleGroupItem><ToggleGroupItem value="week" className={choice}>{t("week")}</ToggleGroupItem>
        </ToggleGroup>
      </div>
    </div>
    {/* Desktop: existing toolbar. */}
    <div className="flex flex-wrap items-center justify-between gap-3 max-lg:hidden">
      <div className="flex items-center gap-1">
        <Button type="button" variant="outline" size="icon" aria-label={t(`previous.${view}`)} onClick={() => step(-1)}><ChevronLeft aria-hidden="true" /></Button>
        <Button type="button" variant="outline" onClick={() => go({ date: new Date() })}>{t("today")}</Button>
        <Button type="button" variant="outline" size="icon" aria-label={t(`next.${view}`)} onClick={() => step(1)}><ChevronRight aria-hidden="true" /></Button>
        <h2 className="ms-3 text-base font-semibold" aria-live="polite">{title}</h2>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup type="single" variant="outline" value={kind} onValueChange={(value) => { if (value) setKind(value as "all" | Kind); }} aria-label={t("filter")}>
          {kinds.map((value) => <ToggleGroupItem key={value} value={value} className={choice}>{t(`kinds.${value}`)}</ToggleGroupItem>)}
        </ToggleGroup>
        <ToggleGroup type="single" variant="outline" value={view} onValueChange={(value) => { if (value) go({ view: value as "month" | "week" }); }} aria-label={t("view")}>
          <ToggleGroupItem value="month" className={choice}>{t("month")}</ToggleGroupItem><ToggleGroupItem value="week" className={choice}>{t("week")}</ToggleGroupItem>
        </ToggleGroup>
      </div>
    </div>
    {(truncated || postsCut) && <p role="status" data-calendar-truncated="" className="text-sm text-muted-foreground">{t("truncated")}</p>}
    {postsFailed && <p role="status" className="text-sm text-muted-foreground">{t("postsFailed")}</p>}
    {view === "month" ? <>
      <div className="max-lg:hidden">
        <MonthCalendar hideHeader weekStartsOn={1} namespace="OfficeCalendar.month" currentDate={date} events={list} selectedDay={date} renderChip={chip} monthHref={() => pathname} onDaySelect={(next) => go({ date: next })} />
      </div>
      <section aria-labelledby="ministry-day" className="rounded-xl border bg-card p-2">
        <h3 id="ministry-day" className="px-3 py-2 text-sm font-medium">{new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" }).format(date)}</h3>
        {dayList.length ? dayList.map(rowFor) : <>
          <EmptyState icon={CalendarDays} illustration="emptyEvents" title={t("emptyDay")} className="lg:hidden" />
          <EmptyState icon={CalendarDays} size="compact" title={t("emptyDay")} className="max-lg:hidden" />
        </>}
      </section>
    </> : <div className="overflow-hidden rounded-xl border bg-card"><div tabIndex={0} role="region" aria-label={t("week")} className="max-h-[42rem] overflow-y-auto rounded-xl outline-none [&_[data-slot=week-view]>div:first-child]:rounded-t-xl focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <WeekView mode="week" openAt={8} currentDate={weekStart} events={list} label={t("week")} zoneLabel={timeZone.split("/").pop()!.replaceAll("_", " ")} renderChip={block} allDay={{ label: t("allDay"), render: allDayChip }} onEventSelect={open}
        overlap={{ moreLabel: (count) => t("moreAt", { count }), moreText: (count) => t("more_count", { count }), title: t("together"), renderRow: rowFor }} /></div></div>}
  </div>;
}
