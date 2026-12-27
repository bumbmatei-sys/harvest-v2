/** Harvest-owned phone planner, as the founder's approved drawing (docs/design/reference/social, 23 Dec 2026): a week strip, the chosen day's cards and a round button to write. Composed from the shared header buttons, phone sheet and installed Calendar; no kit code. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { addDays, format, isSameDay } from "date-fns";
import { ArrowLeft, ChevronDown, Ellipsis, ListFilter, PenLine, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { PlannerCard } from "@/components/social/planner/planner-card";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneHeaderActions } from "@/components/phone-nav/header-actions";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import type { PlannerEntry } from "@/lib/social/planner-entries";
import { cn } from "@/lib/utils";
import { UpLink } from "@/components/shared/up-link";

export function PlannerPhone({ tenantId, zone, weekStart, day, onDay, entries, loading, failed, filters, menu, backHref, writeHref, onOpen, busy, onApprove, onDecline }: {
  tenantId: string; zone: string; weekStart: Date; day: Date; onDay: (day: Date) => void; entries: readonly PlannerEntry[]; loading: boolean; failed: boolean;
  /** The filter fields, shown in their own drawer. */ filters: React.ReactNode; /** Rows of the ••• menu. */ menu: React.ReactNode; backHref: string; writeHref: (day: Date) => string;
  onOpen: (entry: PlannerEntry) => void; busy: boolean; onApprove: (entry: PlannerEntry) => void; onDecline: (entry: PlannerEntry) => void;
}) {
  const t = useTranslations("SocialPublish.planner");
  const [picking, setPicking] = useState(false), [filtering, setFiltering] = useState(false);
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const onDate = (date: Date) => entries.filter((entry) => isSameDay(new Date(entry.at), date));
  const shown = onDate(day), today = isSameDay(day, new Date());
  const month = format(day, "MMMM"), heading = today ? t("today") : format(day, "EEEE, MMMM d");
  return <div className="fixed inset-0 z-[41] flex flex-col bg-background" data-testid="planner-phone" data-density="comfortable">
    <header className="phone-header-curve relative z-10 mb-3 flex min-h-14 shrink-0 items-center gap-2.5 px-3.5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2">
      <PhoneRoundButton asChild label={t("back")}><UpLink href={backHref}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></UpLink></PhoneRoundButton>
      <h1 className="sr-only">{t("plannerTitle")}</h1>
      <Button type="button" variant="ghost" className="min-h-11 px-2 text-[1.375rem] font-bold" aria-label={t("pickDay", { month })} onClick={() => setPicking(true)} data-testid="calendar-title">{month}<ChevronDown aria-hidden="true" /></Button>
      <div className="ms-auto"><PhoneHeaderActions>
        <PhoneRoundButton label={t("filter")} onClick={() => setFiltering(true)}><ListFilter aria-hidden="true" className="size-5" /></PhoneRoundButton>
        <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("more")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">{menu}</DropdownMenuContent></DropdownMenu>
      </PhoneHeaderActions></div>
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto pb-24">
      <div role="group" aria-label={t("agendaDays")} className="grid grid-cols-7 px-2">
        {days.map((date) => { const count = onDate(date).length, picked = isSameDay(date, day);
          return <button key={date.toISOString()} type="button" data-testid="agenda-day" aria-pressed={picked} aria-label={t("agendaDay", { day: format(date, "EEEE, MMMM d"), count })} onClick={() => onDay(date)}
            className="flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-lg text-xs text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <span aria-hidden="true">{format(date, "EEE")}</span>
            <span aria-hidden="true" className={cn("grid size-9 place-items-center rounded-full text-base font-semibold text-foreground", picked && "bg-primary text-primary-foreground")}>{format(date, "d")}</span>
            <span aria-hidden="true" className={cn("size-1 rounded-full", count > 0 ? "bg-primary" : "bg-transparent")} /></button>; })}
      </div>
      <section aria-live="polite" aria-labelledby="planner-agenda-day" className="space-y-3 px-3.5 pt-2" data-testid="day-agenda">
        <h2 id="planner-agenda-day" className="text-base font-semibold">{heading}</h2>
        {failed && <Alert variant="destructive" role="alert"><AlertDescription>{t("loadFailed")}</AlertDescription></Alert>}
        {loading ? <Skeleton className="h-24 w-full rounded-[20px]" /> : <ul className="m-0 list-none space-y-3 p-0">
          {shown.map((entry) => <li key={entry.id}><PlannerCard tenantId={tenantId} entry={entry} zone={zone} busy={busy} onOpen={() => onOpen(entry)} onApprove={() => onApprove(entry)} onDecline={() => onDecline(entry)} /></li>)}
        </ul>}
        <Button asChild variant="ghost" className="mt-3 min-h-14 w-full justify-start rounded-[20px] border border-dashed text-base text-muted-foreground">
          <Link href={writeHref(day)} prefetch={false}><Plus aria-hidden="true" />{today ? t("writeToday") : t("writeForDay", { day: format(day, "MMMM d") })}</Link></Button>
      </section>
    </div>
    <Link href={writeHref(day)} prefetch={false} aria-label={t("newPost")} data-testid="planner-write"
      className="absolute end-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><PenLine aria-hidden="true" className="size-6" /></Link>
    <PhoneSheet open={picking} onOpenChange={setPicking}><PhoneSheetContent title={t("chooseDay")} closeLabel={t("close")}>
      <Calendar mode="single" weekStartsOn={1} selected={day} defaultMonth={day} onSelect={(date) => { if (date) { onDay(date); setPicking(false); } }} className="mx-auto" />
    </PhoneSheetContent></PhoneSheet>
    <PhoneSheet open={filtering} onOpenChange={setFiltering}><PhoneSheetContent title={t("filter")} closeLabel={t("close")}>{filters}</PhoneSheetContent></PhoneSheet>
  </div>;
}
