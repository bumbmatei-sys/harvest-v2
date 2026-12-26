/** Harvest-owned composition: the shared Calendar (stock shadcn) with the free days marked, and the free times of the chosen day as pills. Drawn after docs/design/reference/booking (day, dbook). */
"use client";
import { useMemo, useState, type ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Skeleton } from "@/components/ui/skeleton";
import { bookingCard } from "@/components/bookings/row";
import { dayDate, dayKeyOf, dayPrint, monthStart, zoneCity, zoneDay } from "@/lib/booking-ui";
import { cn } from "@/lib/utils";

export function SlotPicker({ slots, zone, month, onMonth, day, onDay, value, onPick, loading = false, failed = false, onRetry, className, columns }: {
  /** Free starts, ISO. */ slots: readonly string[]; zone: string; /** The first day of the month shown. */ month: string; onMonth: (first: string) => void;
  day: string | null; onDay: (day: string) => void; value: string | null; onPick: (start: string) => void; loading?: boolean; className?: string;
  /** The times could not be fetched: said, never shown as "no free times". */ failed?: boolean; onRetry?: () => void;
  /** The computer window: what is booked on the left, the button under the month, the times in their own column. */ columns?: { info: ReactNode; footer: ReactNode };
}) {
  const t = useTranslations("Booking.picker"), format = useFormatter();
  const free = useMemo(() => new Set(slots.map((slot) => zoneDay(slot, zone))), [slots, zone]);
  const shown = day && free.has(day) ? day : [...free].sort().find((key) => key.startsWith(month.slice(0, 7))) ?? null;
  const times = shown ? slots.filter((slot) => zoneDay(slot, zone) === shown) : [];
  // Nothing is booked in the past, so the month arrow stops at this month.
  const [first] = useState(() => dayDate(monthStart(zoneDay(Date.now(), zone))));
  const calendar = <Calendar mode="single" showOutsideDays={false} startMonth={first} month={dayDate(month)} onMonthChange={(next) => onMonth(dayKeyOf(next))}
    selected={shown ? dayDate(shown) : undefined} onSelect={(next) => { if (next) onDay(dayKeyOf(next)); }} disabled={(date) => !free.has(dayKeyOf(date))}
    formatters={{ formatWeekdayName: (date) => format.dateTime(dayPrint(dayKeyOf(date)), { weekday: "narrow", timeZone: "UTC" }) }}
    modifiers={{ free: (date) => free.has(dayKeyOf(date)) }} modifiersClassNames={{ free: "[&_button]:bg-primary/10 [&_button]:font-semibold [&_button]:text-primary [&_button[data-selected-single=true]]:bg-primary [&_button[data-selected-single=true]]:text-primary-foreground" }}
    // Round days with room between them (none below 400px, where seven 44px days only just fit); the month's name on the left and both arrows on the right.
    className="w-full bg-transparent p-0 [--cell-size:2.75rem] [&_button[data-day]]:rounded-full [&_td]:p-0 min-[400px]:[&_td]:p-0.5"
    classNames={{ root: "w-full", today: "", nav: "absolute inset-x-0 top-0 flex w-full items-center justify-end gap-1", month_caption: "flex h-(--cell-size) w-full items-center justify-start px-2", caption_label: "text-[17px] font-semibold tracking-tight select-none" }} />;
  const heading = <h2 className="font-semibold" aria-live="polite">{shown ? format.dateTime(dayPrint(shown), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) : ""}</h2>;
  const list = loading ? <div className={cn("grid gap-2", columns ? "grid-cols-1" : "grid-cols-3")} aria-busy="true">{[0, 1, 2, 3, 4, 5].map((n) => <Skeleton key={n} className="h-11 rounded-full" />)}</div>
    : failed ? <div role="alert" className="flex flex-col items-start gap-2 px-1 text-sm text-muted-foreground" data-slot-failed="">{t("failed")}<Button type="button" variant="outline" className="h-11 rounded-full px-5" onClick={onRetry}>{t("retry")}</Button></div>
    : times.length === 0 ? <p className="px-1 text-sm text-muted-foreground" data-slot-none="">{t("none")}</p>
      : <ul className={cn("grid gap-2", columns ? "grid-cols-1" : "grid-cols-3")} data-slot-times="">{times.map((slot) => <li key={slot}>
        <Button type="button" data-accent-action="" variant={slot === value ? "default" : "ghost"} aria-pressed={slot === value}
          className={cn("h-11 w-full rounded-full text-[15px] tabular-nums", slot !== value && (columns ? "bg-muted hover:bg-accent" : "bg-card shadow-soft hover:bg-card"))} onClick={() => onPick(slot)}>
          {format.dateTime(new Date(slot), { hour: "numeric", minute: "2-digit", timeZone: zone })}
        </Button></li>)}</ul>;
  if (columns) return <div className={cn("grid min-h-[36rem] grid-cols-[18rem_minmax(0,1fr)_15.5rem]", className)} data-slot-picker="">
    <div className="border-e p-6">{columns.info}</div>
    <div className="flex flex-col gap-4 p-6">{calendar}<div className="mt-auto">{columns.footer}</div></div>
    <div className="flex max-h-[36rem] min-h-0 flex-col gap-4 border-s p-6 pt-16">{heading}<div className="min-h-0 flex-1 overflow-y-auto">{list}</div></div>
  </div>;
  return <div className={cn("flex flex-col gap-4", className)} data-slot-picker="">
    <div className={cn(bookingCard, "p-2 min-[400px]:p-3")} data-slot-card="">{calendar}</div>
    <div className="flex items-baseline justify-between gap-3 px-1">{heading}<span className="text-sm text-muted-foreground">{t("zone", { city: zoneCity(zone) })}</span></div>
    {list}
  </div>;
}
