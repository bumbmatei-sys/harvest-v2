/** Harvest-owned composition, no kit code of its own: the shared MonthCalendar (from the founder-supplied Shadcn UI Kit calendar app) with the Volunteers label set, and a Card row for the chosen day (dashboard-dropdown2 row style). Notes: docs/ui-sources.md. */
"use client";
import { useMemo, useState } from "react";
import { format as formatDay } from "date-fns";
import { useFormatter, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { CalendarX2 } from "lucide-react";
import type { CalendarEvent } from "@/lib/event-view";
import { dayDate } from "@/lib/volunteer-roster-ui";
import { MonthCalendar } from "@/components/events/month-calendar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { RosterContext } from "./volunteers-screen";

/**
 * The month of unavailable days. Everyone marks their own days (tap a day, then Mark unavailable); staff also see who else is away, a member sees only
 * their own days (the roster API returns no one else's).
 */
export function AvailabilityView({ context, month }: { context: RosterContext; month: string }) {
  const t = useTranslations("Volunteers"), format = useFormatter();
  const { roster, names, me, manage, today, act } = context;
  const [selected, setSelected] = useState<string>(month <= today && today.slice(0, 7) === month.slice(0, 7) ? today : month);
  const [busy, setBusy] = useState(false);
  const events: CalendarEvent[] = useMemo(() => roster.availability.map((row) => {
    const start = dayDate(row.unavailableDate);
    return { id: `${row.userId}:${row.unavailableDate}`, title: row.userId === me ? t("availability.away") : names.users[row.userId] ?? t("volunteer"), start, end: start, allDay: true, status: "published", ended: false };
  }), [roster.availability, me, names, t]);
  const away = roster.availability.filter((row) => row.unavailableDate === selected);
  const mine = away.some((row) => row.userId === me);
  const others = away.filter((row) => row.userId !== me);

  async function toggle() {
    setBusy(true);
    await act({ action: "availability", date: selected, unavailable: !mine });
    setBusy(false);
  }

  return <div className="space-y-4" data-availability="">
    <div className="overflow-hidden rounded-xl border bg-card">
      <MonthCalendar currentDate={dayDate(month)} events={events} namespace="Volunteers.availability" weekStartsOn={1} hideHeader
        selectedDay={dayDate(selected)} onDaySelect={(day) => setSelected(formatDay(day, "yyyy-MM-dd"))}
        monthHref={(value) => `/workspaces/${context.tenantId}/volunteers?tab=availability&day=${value}-01`}
        renderChip={(event) => <span className="truncate">{event.title}</span>} />
    </div>
    <Card className="gap-0 py-0" data-availability-day={selected}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-3">
        <CalendarX2 aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="truncate text-sm font-medium" aria-live="polite">{t("availability.selected", { day: format.dateTime(printableDay(dayDate(selected)), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }) })}</p>
          <p className="truncate text-xs text-muted-foreground">{mine ? t("availability.away") : null}{manage && others.length > 0 ? `${mine ? " · " : ""}${t("availability.awayCount", { count: others.length })}` : null}</p>
        </div>
        <Button size="sm" variant={mine ? "outline" : "default"} className="max-lg:min-h-12 max-lg:w-full max-lg:rounded-full" disabled={busy} onClick={() => void toggle()} data-availability-toggle="">
          {mine ? t("availability.unmark") : t("availability.mark")}
        </Button>
      </div>
      {manage && others.length > 0 && <ul className="divide-y border-t px-3.5">{others.map((row) => <li key={row.userId} className="flex min-h-11 items-center text-sm">{names.users[row.userId] ?? t("volunteer")}</li>)}</ul>}
    </Card>
  </div>;
}
