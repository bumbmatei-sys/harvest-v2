/** Derived from Shadcn UI Kit item event-calendar4 (premium), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useState } from "react";
import {
  addDays,
  addMonths,
  endOfMonth,
  format,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek
} from "date-fns";
import { CalendarClock, ChevronDown, ChevronRight, FileText, List, CalendarDays, MoreHorizontal, PenLine, Plus, SlidersHorizontal, UserCog } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SettingsLink } from "@/components/settings/settings-link";
import { PhoneScheduleMenu } from "@/components/social/phone/phone-schedule-menu";
import type { ConnectionView, PlannerItem, Schedule } from "@/lib/social/api";
import { platformLabels } from "@/lib/social/labels";
import { socialPlatforms } from "@/lib/social/platforms";
import { formatClock } from "@/lib/social/time";

export type QueueDay = { key: string; title: string; date: string; groups: PlannerItem[][] };

function EntryList({
  title,
  entries,
  empty,
  zone,
  onOpen
}: {
  title: string;
  entries: PlannerItem[];
  empty: string;
  zone: string;
  onOpen: (item: PlannerItem) => void;
}) {
  const t = useTranslations("SocialPublish.planner"), locale = useLocale();
  return (
    <section className="flex flex-col gap-3" aria-live="polite">
      <h2 className="text-muted-foreground text-sm">{title}</h2>
      {entries.length === 0 ? (
        <p className="text-muted-foreground text-sm">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {entries.map((entry) => (
            <li key={entry.id}>
              <button type="button" onClick={() => onOpen(entry)} data-testid="month-entry"
                className="flex min-h-11 w-full items-start gap-3 rounded-lg py-1.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <Badge variant="outline" className="w-20 shrink-0 justify-start tabular-nums">
                  <span className={cn("size-1.5 rounded-full", entry.status === "failed" ? "bg-destructive" : entry.status === "published" ? "bg-chart-2" : "bg-chart-1")} />
                  {formatClock(entry.at, entry.displayTimezone || zone, locale)}
                </Badge>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="line-clamp-2 text-sm leading-snug">{entry.summary || t("noText")}</span>
                  <span className="text-muted-foreground text-xs">{entry.platform ? platformLabels[entry.platform] : ""}</span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function MonthPanel({
  month,
  selected,
  onSelect,
  markerFor
}: {
  month: Date;
  selected: Date;
  onSelect: (date: Date) => void;
  markerFor: (date: Date) => string | undefined;
}) {
  const first = startOfMonth(month);
  const gridStart = startOfWeek(first, { weekStartsOn: 1 });
  const weeks = Math.ceil(((first.getDay() + 6) % 7 + endOfMonth(month).getDate()) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, index) => addDays(gridStart, index));

  return (
    <div className="w-full" data-testid="queue-month">
      <div className="grid grid-cols-7">
        {cells.slice(0, 7).map((date) => (
          <div
            key={date.toISOString()}
            className="text-muted-foreground pb-4 text-center text-xs font-medium tracking-wider uppercase"
            aria-hidden="true"
          >
            {format(date, "EEE")}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-2">
        {cells.map((date) => {
          const inMonth = isSameMonth(date, month);
          const isSelected = inMonth && isSameDay(date, selected);
          const marker = inMonth ? markerFor(date) : undefined;

          return (
            <div key={date.toISOString()} className="flex items-center justify-center">
              <Button
                variant={isSelected ? "default" : "ghost"}
                size="icon"
                disabled={!inMonth}
                aria-label={format(date, "PPPP")}
                aria-pressed={isSelected}
                onClick={() => onSelect(date)}
                className={cn("relative size-11 font-normal", !inMonth && "text-muted-foreground")}
                data-testid="month-day"
              >
                {format(date, "d")}
                {marker && (
                  <span
                    className={cn(
                      "absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full",
                      isSelected ? "bg-primary-foreground" : marker
                    )}
                  />
                )}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The Scheduled queue on phones (Eden 04, prototype Scheduled): the schedule menu, a filter button and a List or Month toggle; a Drafts row; the upcoming
 * posts grouped by day (or the empty state with New post and Change posting times); posts that need attention; Sent. Month shows the queue as a month
 * grid with a marker per day and that day's posts under it. The page's Compose, Calendar and Social accounts links sit in the More menu.
 */
export function PhoneQueue({ tenantId, zone, schedules, schedule, onSchedule, onNewSchedule, onManage, connections, account, platform, onFilter, draftCount, onDrafts,
  items, failed, days, attention, sent, renderCard, onOpen }: {
  tenantId: string; zone: string; schedules: readonly Schedule[]; schedule: string; onSchedule: (id: string) => void; onNewSchedule: () => void; onManage: () => void;
  connections: readonly ConnectionView[]; account: string; platform: string; onFilter: (patch: Record<string, string>) => void; draftCount: number; onDrafts: () => void;
  items: PlannerItem[] | null; failed: boolean; days: readonly QueueDay[]; attention: readonly PlannerItem[][]; sent: readonly PlannerItem[][];
  renderCard: (entry: PlannerItem[], kind: "scheduled" | "sent" | "attention") => React.ReactNode; onOpen: (item: PlannerItem) => void;
}) {
  const t = useTranslations("SocialPhone.queue"), p = useTranslations("SocialPublish.planner"), nav = useTranslations("SocialPublish.nav"), locale = useLocale();
  const base = `/workspaces/${tenantId}/social`;
  const [view, setView] = useState<"list" | "month">("list"), [filtersOpen, setFiltersOpen] = useState(false);
  const [selected, setSelected] = useState(() => startOfDay(new Date()));
  const month = startOfMonth(selected);
  const months = Array.from({ length: 13 }, (_, index) => addMonths(startOfMonth(new Date()), index - 2));
  const visible = items ?? [];
  const dayPosts = visible.filter((item) => isSameDay(new Date(item.at), selected)).sort((a, b) => a.at.localeCompare(b.at));
  const markerFor = (date: Date) => {
    const found = visible.filter((item) => isSameDay(new Date(item.at), date));
    if (found.length === 0) return undefined;
    return found.some((item) => item.status === "failed") ? "bg-destructive" : found.every((item) => item.status === "published") ? "bg-chart-2" : "bg-chart-1";
  };
  const filtered = !!account || !!platform;
  const zoneName = (zone.split("/").pop() ?? zone).replace(/_/g, " ");
  const newPost = `${base}/compose`;

  const header = <header className="flex items-start justify-between gap-3">
    <div className="min-w-0"><h1 className="text-[22px] font-semibold tracking-tight">{p("queueTitle")}</h1><p className="text-muted-foreground mt-0.5 truncate text-sm">{t("subtitle", { count: days.reduce((sum, day) => sum + day.groups.length, 0), zone: zoneName })}</p></div>
    <div className="-mr-1.5 flex shrink-0 items-center">
      <Link href={newPost} prefetch={false} aria-label={p("newPost")} className="group inline-flex h-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 w-11"><span className="inline-flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors group-hover:bg-primary/90 [&_svg]:size-4"><Plus aria-hidden="true" /></span></Link>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><button type="button" className="group inline-flex h-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 w-11" aria-label={t("more")} data-testid="queue-more"><span className="inline-flex size-8 items-center justify-center rounded-full border bg-background shadow-xs transition-colors group-hover:bg-muted dark:bg-input/30 [&_svg]:size-4"><MoreHorizontal aria-hidden="true" /></span></button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem asChild className="min-h-11"><Link href={newPost} prefetch={false}><PenLine />{nav("compose")}</Link></DropdownMenuItem>
          <DropdownMenuItem asChild className="min-h-11"><Link href={`${base}/planner?view=calendar`} prefetch={false}><CalendarClock />{nav("calendar")}</Link></DropdownMenuItem>
          <DropdownMenuItem asChild className="min-h-11"><SettingsLink section="connections" href={`${base}/accounts`}><UserCog />{nav("accounts")}</SettingsLink></DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  </header>;

  const controls = <div className="flex items-center justify-between gap-2">
    <PhoneScheduleMenu schedules={schedules} value={schedule} onChange={onSchedule} onNew={onNewSchedule} onManage={onManage} />
    <div className="-mr-1.5 flex items-center gap-1">
      <ToggleGroup type="single" value={view} onValueChange={(value) => { if (value) setView(value as "list" | "month"); }} aria-label={t("view")}>
        <ToggleGroupItem value="list" aria-label={t("list")} className="group h-11 shrink-0 rounded-full border-0 bg-transparent px-0 shadow-none hover:bg-transparent data-[state=on]:bg-transparent w-10" data-testid="queue-view-list"><span className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground group-data-[state=on]:border-transparent group-data-[state=on]:bg-foreground group-data-[state=on]:text-background w-9 justify-center px-0 [&_svg]:size-4"><List aria-hidden="true" /></span></ToggleGroupItem>
        <ToggleGroupItem value="month" aria-label={p("month")} className="group h-11 shrink-0 rounded-full border-0 bg-transparent px-0 shadow-none hover:bg-transparent data-[state=on]:bg-transparent w-10" data-testid="queue-view-month"><span className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground group-data-[state=on]:border-transparent group-data-[state=on]:bg-foreground group-data-[state=on]:text-background w-9 justify-center px-0 [&_svg]:size-4"><CalendarDays aria-hidden="true" /></span></ToggleGroupItem>
      </ToggleGroup>
      <button type="button" className="group inline-flex h-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 relative w-11" aria-label={p("filters")} onClick={() => setFiltersOpen(true)} data-testid="queue-filters">
        <span className="inline-flex size-8 items-center justify-center rounded-full border bg-background shadow-xs transition-colors group-hover:bg-muted dark:bg-input/30 [&_svg]:size-4"><SlidersHorizontal aria-hidden="true" /></span>{filtered && <span className="bg-primary absolute top-2 right-2 size-2 rounded-full" aria-hidden="true" />}
      </button>
    </div>
  </div>;

  const draftsRow = <button type="button" onClick={onDrafts} data-testid="drafts-row"
    className="bg-card flex min-h-14 w-full items-center gap-3 rounded-2xl border px-4 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
    <FileText className="text-muted-foreground size-5" aria-hidden="true" />
    <span className="flex-1 text-base font-medium">{p("draftsTitle")}</span>
    <span className="text-muted-foreground tabular-nums" data-testid="draft-count">{draftCount}</span>
    <ChevronRight className="text-muted-foreground size-5" aria-hidden="true" />
  </button>;

  const empty = <div className="flex flex-col items-center gap-3 rounded-2xl border px-6 py-10 text-center" data-testid="queue-empty">
    <span className="bg-primary/15 text-primary flex size-14 items-center justify-center rounded-2xl"><CalendarClock className="size-7" aria-hidden="true" /></span>
    <h3 className="text-base font-semibold">{t("emptyTitle")}</h3>
    <p className="text-muted-foreground text-sm">{t("emptyBody")}</p>
    <Button asChild size="responsive" className="rounded-full px-6"><Link href={newPost} prefetch={false}>{p("newPost")}</Link></Button>
    <Button type="button" variant="link" size="responsive" className="text-muted-foreground" onClick={onManage}>{t("changeTimes")}</Button>
  </div>;

  const list = <div className="flex flex-col gap-6" data-testid="queue-list">
    {attention.length > 0 && <section className="space-y-3" data-testid="attention"><h2 className="text-destructive text-sm font-medium">{p("attention", { count: attention.length })}</h2>{attention.map((entry) => renderCard(entry, "attention"))}</section>}
    <section className="space-y-3"><h2 className="text-muted-foreground text-sm">{t("upcoming")}</h2>
      {days.length === 0 ? empty : days.map((day) => <div key={day.key} data-queue-day={day.key} className="space-y-3">
        <h3 className="text-sm font-semibold">{day.title} <span className="text-muted-foreground font-normal">{day.date}</span></h3>
        {day.groups.map((entry) => renderCard(entry, "scheduled"))}</div>)}
    </section>
    <section className="space-y-3"><h2 className="text-muted-foreground text-sm">{p("sent")}</h2>
      {sent.length === 0 ? <p className="text-muted-foreground text-sm">{p("nothingSent")}</p> : sent.map((entry) => renderCard(entry, "sent"))}</section>
  </div>;

  const monthView = <div className="flex flex-col gap-6">
    <div className="flex flex-col items-start">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="responsive" className="text-muted-foreground -ml-3 text-base" data-testid="month-picker">
            {new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(month)}
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-72 min-w-40">
          <DropdownMenuRadioGroup value={format(month, "yyyy-MM")} onValueChange={(value) => { const found = months.find((item) => format(item, "yyyy-MM") === value); if (found) setSelected(found); }}>
            {months.map((item) => (
              <DropdownMenuRadioItem key={item.toISOString()} value={format(item, "yyyy-MM")} className="min-h-11">
                {new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(item)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="text-4xl leading-none font-semibold tracking-tight tabular-nums">{format(selected, "dd")}</span>
      <span className="mt-1.5 text-lg font-medium">{new Intl.DateTimeFormat(locale, { weekday: "long" }).format(selected)}</span>
    </div>
    <MonthPanel month={month} selected={selected} onSelect={setSelected} markerFor={markerFor} />
    <EntryList title={new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric" }).format(selected)} entries={dayPosts} empty={p("emptyDay")} zone={zone} onOpen={onOpen} />
  </div>;

  return <div className="flex min-w-0 flex-col gap-4" data-testid="phone-queue">
    {header}
    {controls}
    {draftsRow}
    {items === null && !failed ? <Skeleton className="h-64 w-full" /> : failed ? <Alert variant="destructive" role="alert"><AlertDescription>{p("loadFailed")}</AlertDescription></Alert> : view === "list" ? list : monthView}
    <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
      <SheetContent side="bottom" className="rounded-t-[25px] px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SheetHeader className="px-0"><SheetTitle className="text-[17px]">{p("filters")}</SheetTitle><SheetDescription className="sr-only">{p("filters")}</SheetDescription></SheetHeader>
        <div className="space-y-3">
          <NativeSelect aria-label={p("account")} value={account} onChange={(event) => onFilter({ account: event.target.value })} className="min-h-11 w-full">
            <NativeSelectOption value="">{p("allAccounts")}</NativeSelectOption>{connections.map((connection) => <NativeSelectOption key={connection.id} value={connection.id}>{connection.displayName ?? platformLabels[connection.platform]}</NativeSelectOption>)}</NativeSelect>
          <NativeSelect aria-label={p("platform")} value={platform} onChange={(event) => onFilter({ platform: event.target.value })} className="min-h-11 w-full">
            <NativeSelectOption value="">{p("allPlatforms")}</NativeSelectOption>{socialPlatforms.filter((value) => connections.some((connection) => connection.platform === value)).map((value) => <NativeSelectOption key={value} value={value}>{platformLabels[value]}</NativeSelectOption>)}</NativeSelect>
          <Button type="button" size="responsive" className="w-full rounded-full" onClick={() => setFiltersOpen(false)}>{t("done")}</Button>
        </div>
      </SheetContent>
    </Sheet>
  </div>;
}
