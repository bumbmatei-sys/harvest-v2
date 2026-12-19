"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarSync, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { HomeEmptyCard, HomeFocus, type FocusRow, type HomeSheetConfig } from "./home-focus";

/**
 * The Home Calendar tab on the unified phone (founder's home-reference.html, Calendar): the day as a heading, "Schedule" with "+ Event", then the day's events and
 * due tasks as in Today. The Office calendar is not deleted and is mounted once: inline from 1024px, and on a phone behind "Connect calendar" in the ••• sheet,
 * where the same element becomes a full-height sheet (so its state survives a resize and no second copy exists).
 */
export function HomeCalendarPhone({ date, rows, sheet, addEventHref, calendar }: { date: string; rows: readonly FocusRow[]; sheet: HomeSheetConfig; addEventHref: string | null; calendar: React.ReactNode }) {
  const t = useTranslations("MinistryHome.calendarTab"), shell = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false), panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // A modal sheet: focus moves into it, everything else on the page is inert while it is open, and focus returns to the ••• that opened it.
    const node = panel.current, inerted: HTMLElement[] = [];
    for (let el: HTMLElement | null = node; el && el !== document.body; el = el.parentElement) for (const sibling of el.parentElement?.children ?? []) if (sibling !== el && sibling instanceof HTMLElement && !sibling.inert) { sibling.inert = true; inerted.push(sibling); }
    node?.focus();
    // Escape closes this sheet only when no menu or dialog of the calendar itself is open above it (those take the key first).
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector('[data-state="open"][role="dialog"], [data-state="open"][role="menu"], [data-radix-popper-content-wrapper]')) setOpen(false); };
    window.addEventListener("keydown", close);
    return () => { window.removeEventListener("keydown", close); for (const el of inerted) el.inert = false; document.querySelector<HTMLElement>("[data-home-calendar-phone] [data-phone-more]")?.focus(); };
  }, [open]);
  return <>
    <div data-home-calendar-phone className="flex flex-col lg:hidden">
      <div className="flex items-center justify-between gap-2">
        <p role="heading" aria-level={1} className="min-w-0 text-[23px] leading-[1.3] font-bold tracking-[-0.85px]">{date}</p>
        <PhoneMoreSheet className="-my-2" title={t("title")} actions={[{ id: "connect", label: t("connect"), icon: CalendarSync, onSelect: () => setOpen(true) }]} />
      </div>
      <div className="mt-[18px] mb-[9px] mx-px flex min-h-[29px] items-center justify-between gap-2">
        <h2 id="home-calendar-schedule" className="text-base font-bold tracking-[-0.4px]">{t("schedule")}</h2>
        {addEventHref && <Link href={addEventHref} prefetch={false} className="text-[var(--hv-link)] relative inline-flex min-h-8 items-center text-[13px] font-semibold after:absolute after:-inset-x-2 after:-inset-y-1.5 after:content-['']">{t("addEvent")}</Link>}
      </div>
      {rows.length > 0 ? <HomeFocus rows={rows} sheet={sheet} /> : <HomeEmptyCard id="calendar" text={t("empty")} />}
    </div>
    {open && <div aria-hidden="true" className="fixed inset-0 z-50 bg-[var(--hv-shade)] lg:hidden" onClick={() => setOpen(false)} />}
    <div ref={panel} tabIndex={open ? -1 : undefined} role={open ? "dialog" : undefined} aria-modal={open ? true : undefined} aria-label={open ? t("connect") : undefined}
      className={cn(open ? "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-50 max-lg:h-[94dvh] max-lg:overflow-y-auto max-lg:rounded-t-[23px] max-lg:bg-[var(--hv-menu)] max-lg:px-4 max-lg:pt-3 max-lg:pb-[calc(24px+env(safe-area-inset-bottom))] outline-none" : "max-lg:hidden")}>
      {open && <div className="mb-2 flex items-center justify-between lg:hidden"><p className="text-xl font-[650] tracking-[-0.55px]">{t("connect")}</p>
        <button type="button" aria-label={shell("phoneBack")} onClick={() => setOpen(false)} className="relative flex size-11 items-center justify-center rounded-[12px] outline-none hover:bg-[var(--hv-icon-hover)] focus-visible:ring-[3px] focus-visible:ring-ring/50"><X aria-hidden="true" className="size-5" /></button></div>}
      {calendar}
    </div>
  </>;
}
