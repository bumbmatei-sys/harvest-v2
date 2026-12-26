/** Harvest-owned composition: the shared Calendar (stock shadcn) with the free days marked, and the free times of the chosen day as pills. Drawn after docs/design/reference/booking (day, dbook). */
"use client";
import { useMemo } from "react";
import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Skeleton } from "@/components/ui/skeleton";
import { dayDate, dayKeyOf, dayPrint, zoneCity, zoneDay } from "@/lib/booking-ui";
import { cn } from "@/lib/utils";

export function SlotPicker({ slots, zone, month, onMonth, day, onDay, value, onPick, loading = false, className }: {
  /** Free starts, ISO. */ slots: readonly string[]; zone: string; /** The first day of the month shown. */ month: string; onMonth: (first: string) => void;
  day: string | null; onDay: (day: string) => void; value: string | null; onPick: (start: string) => void; loading?: boolean; className?: string;
}) {
  const t = useTranslations("Booking.picker"), format = useFormatter();
  const free = useMemo(() => new Set(slots.map((slot) => zoneDay(slot, zone))), [slots, zone]);
  const shown = day && free.has(day) ? day : [...free].sort().find((key) => key.startsWith(month.slice(0, 7))) ?? null;
  const times = shown ? slots.filter((slot) => zoneDay(slot, zone) === shown) : [];
  return <div className={cn("flex flex-col gap-4", className)} data-slot-picker="">
    <div className="rounded-2xl border bg-card p-2 shadow-soft">
      <Calendar mode="single" showOutsideDays={false} month={dayDate(month)} onMonthChange={(next) => onMonth(dayKeyOf(next))}
        selected={shown ? dayDate(shown) : undefined} onSelect={(next) => { if (next) onDay(dayKeyOf(next)); }} disabled={(date) => !free.has(dayKeyOf(date))}
        modifiers={{ free: (date) => free.has(dayKeyOf(date)) }} modifiersClassNames={{ free: "rounded-full bg-primary/10 font-semibold text-primary" }}
        className="w-full [--cell-size:2.75rem]" classNames={{ root: "w-full" }} />
    </div>
    <div className="flex items-baseline justify-between gap-3 px-1">
      <h2 className="font-semibold" aria-live="polite">{shown ? format.dateTime(dayPrint(shown), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) : ""}</h2>
      <span className="text-sm text-muted-foreground">{t("zone", { city: zoneCity(zone) })}</span>
    </div>
    {loading ? <div className="grid grid-cols-3 gap-2" aria-busy="true">{[0, 1, 2, 3, 4, 5].map((n) => <Skeleton key={n} className="h-11 rounded-full" />)}</div>
      : times.length === 0 ? <p className="px-1 text-sm text-muted-foreground" data-slot-none="">{t("none")}</p>
        : <ul className="grid grid-cols-3 gap-2" data-slot-times="">{times.map((slot) => <li key={slot}>
          <Button type="button" variant={slot === value ? "default" : "outline"} aria-pressed={slot === value} className="h-11 w-full rounded-full tabular-nums" onClick={() => onPick(slot)}>
            {format.dateTime(new Date(slot), { hour: "numeric", minute: "2-digit", timeZone: zone })}
          </Button></li>)}</ul>}
  </div>;
}
