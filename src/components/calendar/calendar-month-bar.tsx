"use client";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const round = "size-11 rounded-full text-muted-foreground";

/**
 * Shared calendar month bar (month heading + Prev / Today / Next controls), matching Personal Calendar.
 * Optional `children` sit to the right of Next (e.g. desktop add button or Day/Week chips).
 */
export function CalendarMonthBar({
  heading,
  headingAs: Heading = "h2",
  previousLabel,
  todayLabel,
  nextLabel,
  onPrevious,
  onToday,
  onNext,
  className,
  children,
}: {
  heading: string;
  headingAs?: "h1" | "h2";
  previousLabel: string;
  todayLabel: string;
  nextLabel: string;
  onPrevious: () => void;
  onToday: () => void;
  onNext: () => void;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-2", className)}>
      <Heading className="text-[17px] font-semibold" data-calendar-month="" aria-live="polite">{heading}</Heading>
      <div className="flex items-center gap-1.5">
        <Button type="button" variant="ghost" className={round} aria-label={previousLabel} onClick={onPrevious}>
          <ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" />
        </Button>
        <Button type="button" variant="outline" className="relative h-[34px] rounded-full bg-transparent px-3.5 text-xs shadow-none after:absolute after:inset-x-0 after:-inset-y-[5px] lg:h-9" onClick={onToday}>
          {todayLabel}
        </Button>
        <Button type="button" variant="ghost" className={round} aria-label={nextLabel} onClick={onNext}>
          <ChevronRight aria-hidden="true" className="size-5 rtl:rotate-180" />
        </Button>
        {children}
      </div>
    </div>
  );
}
