"use client";
import { useState } from "react";
import Link from "next/link";
import { CalendarSync } from "lucide-react";
import { useTranslations } from "next-intl";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { HomeEmptyCard, HomeFocus, type FocusRow, type HomeSheetConfig } from "./home-focus";

/**
 * The Home Calendar tab on the unified phone (founder's home-reference.html, Calendar): the day as a heading, "Schedule" with "+ Event", then the day's events and
 * due tasks as in Today. The calendar connection (the Office calendar) is not deleted: "Connect calendar" in the ••• sheet opens it as a full-height sheet.
 */
export function HomeCalendarPhone({ date, rows, sheet, addEventHref, connect }: { date: string; rows: readonly FocusRow[]; sheet: HomeSheetConfig; addEventHref: string | null; connect: React.ReactNode }) {
  const t = useTranslations("MinistryHome.calendarTab"), shell = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false);
  return <div data-home-calendar-phone className="flex flex-col lg:hidden">
    <div className="flex items-center justify-between gap-2">
      <p role="heading" aria-level={1} className="min-w-0 text-[23px] leading-[1.3] font-bold tracking-[-0.85px]">{date}</p>
      {connect && <PhoneMoreSheet className="-my-2" title={t("title")} actions={[{ id: "connect", label: t("connect"), icon: CalendarSync, onSelect: () => setOpen(true) }]} />}
    </div>
    <div className="mt-[18px] mb-[9px] mx-px flex min-h-[29px] items-center justify-between gap-2">
      <h2 id="home-calendar-schedule" className="text-base font-bold tracking-[-0.4px]">{t("schedule")}</h2>
      {addEventHref && <Link href={addEventHref} prefetch={false} className="text-[var(--hv-link)] relative inline-flex min-h-8 items-center text-[13px] font-semibold after:absolute after:-inset-x-2 after:-inset-y-1.5 after:content-['']">{t("addEvent")}</Link>}
    </div>
    {rows.length > 0 ? <HomeFocus rows={rows} sheet={sheet} /> : <HomeEmptyCard id="calendar" text={t("empty")} />}
    {connect && <PhoneSheet open={open} onOpenChange={setOpen}><PhoneSheetContent title={t("connect")} closeLabel={shell("phoneBack")} className="h-[94dvh]">{connect}</PhoneSheetContent></PhoneSheet>}
  </div>;
}
