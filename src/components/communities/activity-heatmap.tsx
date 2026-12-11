/** Derived from Shadcn UI Kit item chart28 (premium), registry retrieved 2026-12-05, approved 2026-12-04 (C19 activity heat map). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Activity } from "lucide-react";

import { cn } from "@/lib/utils";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EmptyState } from "@/components/empty-state";
import { buildCalendar, heatYears, type ActivityDay } from "@/lib/community-points-view";

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
const levels = ["bg-muted", "bg-primary/25", "bg-primary/50", "bg-primary/75", "bg-primary"];

/**
 * The activity heat map: one square per UTC day over a calendar year, darker for more activity, with the year toggle, a keyboard-navigable
 * grid, a tooltip and a footer of active days, busiest day and streaks. The numbers come from the server (posts, replies, lessons and events
 * that count for points); nothing is estimated. On phones it is the same grid, scrolled sideways to the latest months first.
 */
export function ActivityHeatmap({ days, today, scope }: { days: ActivityDay[]; today: string; scope: "member" | "community" }) {
  const t = useTranslations("CommunityPoints.heatmap"), format = useFormatter(), locale = useLocale();
  const years = React.useMemo(() => heatYears(days, today), [days, today]);
  const [year, setYear] = React.useState(years[0]);
  const [active, setActive] = React.useState<number | null>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const calendar = React.useMemo(() => buildCalendar(days, year, today), [days, year, today]);
  const activeDay = active === null ? null : calendar.days[active];
  const isCurrentYear = year === years[0];

  // Latest months first: the grid starts scrolled to its right edge.
  React.useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollLeft = node.scrollWidth;
  }, [year]);

  const month = (index: number) => new Date(Date.UTC(2026, index, 1)).toLocaleDateString(locale, { month: "short", timeZone: "UTC" });
  const weekday = (index: number) => new Date(Date.UTC(2026, 0, 4 + index)).toLocaleDateString(locale, { weekday: "short", timeZone: "UTC" });
  const longDay = (date: Date) => format.dateTime(date, { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
  const shortDay = (date: Date) => format.dateTime(date, { month: "short", day: "numeric", timeZone: "UTC" });
  const describe = (count: number, date: Date) => t("day", { count, date: longDay(date) });

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
    let next: number | null = null;
    if (event.key in steps) next = (active ?? calendar.days.length - 1) + steps[event.key];
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = calendar.days.length - 1;
    if (next === null) return;
    event.preventDefault();
    setActive(Math.max(0, Math.min(calendar.days.length - 1, next)));
  };

  const title = t(scope === "member" ? "memberTitle" : "communityTitle");
  if (days.length === 0) return <Card data-testid="activity-heatmap">
    <CardHeader><CardTitle><h2 className="text-base font-semibold">{title}</h2></CardTitle></CardHeader>
    <CardContent><EmptyState icon={Activity} title={t(scope === "member" ? "emptyMember" : "emptyCommunity")} size="compact" /></CardContent>
  </Card>;

  const stats = [
    { label: t("activeDays"), value: t("activeDaysValue", { active: calendar.activeDays, total: calendar.days.length }) },
    { label: t("busiestDay"), value: calendar.best ? t("busiestDayValue", { count: calendar.best.count, date: shortDay(calendar.best.date) }) : t("none") },
    { label: t("longestStreak"), value: t("streakValue", { count: calendar.longest }) },
    { label: t("currentStreak"), value: isCurrentYear ? t("streakValue", { count: calendar.current }) : t("yearClosed") },
  ];
  const columns = `2rem repeat(${calendar.weeks.length}, minmax(0, 1fr))`;

  return (
    <Card className="w-full min-w-0" data-testid="activity-heatmap">
      <CardHeader>
        <CardTitle><h2 className="text-base font-semibold">{title}</h2></CardTitle>
        <CardDescription>{t("summary", { count: calendar.total, year: String(year) })}</CardDescription>
        {years.length > 1 && <CardAction>
          <ToggleGroup type="single" variant="outline" size="sm" spacing={0} value={String(year)} onValueChange={(value) => { if (value) { setYear(Number(value)); setActive(null); } }} aria-label={t("year")}>
            {years.map((item) => <ToggleGroupItem key={item} value={String(item)} className="min-h-11 px-3 tabular-nums lg:min-h-0 lg:px-2.5">{item}</ToggleGroupItem>)}
          </ToggleGroup>
        </CardAction>}
      </CardHeader>

      <CardContent className="space-y-3">
        <div ref={scrollRef} className="-mx-1 overflow-x-auto px-1 pt-1 pb-2" data-testid="heatmap-scroll">
          <div className="min-w-[46rem] space-y-1.5">
            <div className="text-muted-foreground grid gap-1 text-xs" style={{ gridTemplateColumns: columns }} aria-hidden="true">
              {calendar.months.map((entry) => <span key={`${entry.month}-${entry.week}`} className="whitespace-nowrap" style={{ gridColumnStart: entry.week + 2 }}>{month(entry.month)}</span>)}
            </div>
            <div
              role="group"
              tabIndex={0}
              aria-label={t("calendar", { year: String(year) })}
              onKeyDown={onKeyDown}
              onFocus={() => active === null && setActive(calendar.days.length - 1)}
              onBlur={() => setActive(null)}
              onMouseLeave={() => setActive(null)}
              className="focus-visible:ring-ring/50 grid grid-flow-col grid-rows-7 gap-1 rounded-md outline-none focus-visible:ring-[3px]"
              style={{ gridTemplateColumns: columns }}
            >
              {WEEKDAYS.map((index) => <span key={`label-${index}`} aria-hidden="true" className="text-muted-foreground self-center text-xs leading-none">{index % 2 === 1 ? weekday(index) : ""}</span>)}
              {calendar.weeks.flatMap((week, w) => week.map((day, d) => {
                if (!day) return <span key={`${w}-${d}`} aria-hidden="true" />;
                const cell = <span key={`${w}-${d}`} data-level={day.level} onMouseEnter={() => setActive(day.index)} onClick={() => setActive(day.index)}
                  className={cn("aspect-square rounded-[3px]", levels[day.level], active === day.index && "ring-foreground ring-offset-card ring-1 ring-offset-1")} />;
                if (active !== day.index) return cell;
                return <Tooltip key={`${w}-${d}`} open><TooltipTrigger asChild>{cell}</TooltipTrigger>
                  <TooltipContent side="top" sideOffset={6}>{describe(day.count, day.date)}</TooltipContent></Tooltip>;
              }))}
            </div>
          </div>
        </div>

        <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-3 text-xs">
          <p aria-live="polite" className="min-h-4">{activeDay ? describe(activeDay.count, activeDay.date) : t("hint")}</p>
          <div className="flex items-center gap-1" aria-hidden="true">
            <span className="mr-1">{t("less")}</span>
            {levels.map((level) => <span key={level} className={cn("size-2.5 rounded-[2px]", level)} />)}
            <span className="ml-1">{t("more")}</span>
          </div>
        </div>
      </CardContent>

      <CardFooter>
        <dl className="grid w-full grid-cols-2 gap-4 md:grid-cols-4">
          {stats.map((stat) => <div key={stat.label} className="space-y-1">
            <dt className="text-muted-foreground text-xs">{stat.label}</dt>
            <dd className="text-sm font-medium tabular-nums">{stat.value}</dd>
          </div>)}
        </dl>
      </CardFooter>
    </Card>
  );
}
