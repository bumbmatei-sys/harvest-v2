/** Harvest-owned composition: the shared PhoneRoundButton, shadcn Item, Popover, Calendar and Button. Notes: docs/ui-sources. */
"use client";
import { printableDay } from "@/lib/calendar-day";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowLeft, CalendarDays, ChevronRight } from "lucide-react";
import { Calendar } from "@/components/lazy-calendar";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { asDate, localDate, useToday } from "./plan-dates";
import { planHref } from "./plan-rows";
import { usePlanRequest } from "./use-plan-request";

export function StartScreen({ planId, title }: { planId: string; title: string }) {
  const t = useTranslations("ReadingPlans"), format = useFormatter(), router = useRouter(), today = useToday(), { busy, send } = usePlanRequest();
  const [date, setDate] = useState<string | null>(null), [open, setOpen] = useState(false);
  const chosen = date ?? today;
  async function start() {
    if (!await send("/api/account/reading-plans", "POST", { planId, startDate: date ?? localDate() })) return;
    router.replace(`${planHref(planId)}/overview`);
    router.refresh();
  }
  return <div className="mx-auto flex min-h-[calc(100svh-1rem)] w-full max-w-md flex-col lg:min-h-0" data-plan-start="">
    <div className="pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 lg:pt-0">
      <PhoneRoundButton label={t("back")} onClick={() => router.push(planHref(planId))}><ArrowLeft aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
    </div>
    <div className="flex-1 space-y-6 pt-4">
      <div className="space-y-1"><h1 className="text-[28px] leading-tight font-bold tracking-tight text-balance">{t("whenStart")}</h1><p className="text-sm text-muted-foreground">{title}</p></div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" className="h-14 w-full justify-start gap-3 rounded-2xl bg-card px-4 text-[15px] shadow-soft">
            <CalendarDays aria-hidden="true" className="size-5" /><span className="flex-1 text-left">{t("startDate")}</span>
            <span className="text-muted-foreground">{chosen === null || chosen === today ? t("today") : format.dateTime(printableDay(chosen), { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" })}</span>
            <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-0">
          <Calendar mode="single" autoFocus selected={chosen ? asDate(chosen) : undefined} disabled={today ? { before: asDate(today) } : undefined}
            onSelect={(next) => { if (next) { setDate(localDate(next)); setOpen(false); } }} />
        </PopoverContent>
      </Popover>
    </div>
    <div className="sticky bottom-0 pt-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <Button type="button" className="min-h-12 w-full rounded-full text-base" disabled={busy} onClick={() => void start()}>{t("startPlan")}</Button>
    </div>
  </div>;
}
