"use client";
import { cn } from "@/lib/utils";

export type CalendarWeekStripDay = {
  /** ISO calendar day key, YYYY-MM-DD. */
  key: string;
  /** Accessible full date label. */
  ariaLabel: string;
  /** Short weekday letter (e.g. M, T, W). */
  weekday: string;
  /** Day of month number. */
  dayNumber: number;
  /** Whether this day has at least one item. */
  hasItems: boolean;
  /** Whether this day is currently selected. */
  selected: boolean;
};

/**
 * Shared 7-day horizontal strip with item dots and semantic-token active state, matching Personal Calendar.
 */
export function CalendarWeekStrip({
  label,
  days,
  onSelect,
  className,
}: {
  label: string;
  days: readonly CalendarWeekStripDay[];
  onSelect: (dayKey: string) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("grid grid-cols-7 gap-1", className)} data-calendar-week="">
      {days.map((d) => (
        <button
          key={d.key}
          type="button"
          aria-pressed={d.selected}
          aria-label={d.ariaLabel}
          data-day={d.key}
          className={cn(
            "flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-[13px] py-[9px] text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            d.selected ? "bg-[var(--hv-accent-text)] text-[var(--background)]" : "bg-[var(--hv-slot)]"
          )}
          onClick={() => onSelect(d.key)}
        >
          <span aria-hidden="true">{d.weekday}</span>
          <b className="text-sm" aria-hidden="true">{d.dayNumber}</b>
          <i aria-hidden="true" className={cn("size-[5px] rounded-full", d.hasItems ? (d.selected ? "bg-[var(--background)]" : "bg-[color-mix(in_oklab,var(--primary)_65%,var(--hv-slot))]") : "bg-transparent")} />
        </button>
      ))}
    </div>
  );
}
