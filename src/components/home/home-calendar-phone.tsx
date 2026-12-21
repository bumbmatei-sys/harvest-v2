"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays, CalendarPlus, CalendarSync, ChevronRight, Flag, ListChecks, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { ChipRow } from "@/components/discover/discover-chips";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { completeTask, type FocusRow, type HomeSheetConfig } from "./home-focus";
import { HomeRowSheet, type RowAction } from "./home-row-sheet";

const chips = ["all", "events", "tasks"] as const;
type ChipId = (typeof chips)[number];
const icons = { task: ListChecks, campaignTask: Flag, event: CalendarDays } as const;

function focusActions(row: FocusRow, sheet: HomeSheetConfig): RowAction[] {
  const open: RowAction = { id: "open", label: sheet.open, href: row.href };
  if (row.kind !== "task") return [open];
  return [{ id: "complete", label: sheet.complete, primary: true, run: () => completeTask(sheet.tenantId, row.id) }, open];
}

/**
 * The Ministry Calendar on the unified phone (R4 tool pattern: title · search · chips · flat list · •••): the day as a heading with Add event and •••,
 * search and All / Events / Tasks chips, then the day's events and due tasks as flat ItemGroup/Item rows opening the existing row sheet. The Office calendar
 * is mounted once: inline from 1024px, and on a phone behind "Connect calendar" in the ••• sheet.
 */
export function HomeCalendarPhone({ date, rows, sheet, addEventHref, calendar }: { date: string; rows: readonly FocusRow[]; sheet: HomeSheetConfig; addEventHref: string | null; calendar: React.ReactNode }) {
  const t = useTranslations("MinistryHome.calendarTab"), shell = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false), panel = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(""), [view, setView] = useState<ChipId>("all");
  const needle = query.trim().toLowerCase();
  const visible = useMemo(() => rows.filter((row) => {
    if (view === "events" && row.kind !== "event") return false;
    if (view === "tasks" && row.kind === "event") return false;
    return !needle || row.title.toLowerCase().includes(needle);
  }), [rows, view, needle]);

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
    <div data-home-calendar-phone className="flex flex-col space-y-3 lg:hidden">
      <PhoneListHead className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p role="heading" aria-level={1} {...phoneListSlot("title")} className="min-w-0 flex-1 text-[23px] leading-[1.3] font-bold tracking-[-0.85px]">{date}</p>
          <div {...phoneListSlot("actions")} className="flex shrink-0 items-center gap-1.5">
            {addEventHref && <PhoneRoundButton label={t("addEventLabel")} asChild><Link href={addEventHref} prefetch={false}><CalendarPlus aria-hidden="true" className="size-[18px]" /></Link></PhoneRoundButton>}
            <PhoneMoreSheet className="-my-2" title={t("title")} actions={[
              { id: "connect", label: t("connect"), icon: CalendarSync, onSelect: () => setOpen(true) },
            ]} />
          </div>
        </div>
        <div {...phoneListSlot("lead")} className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="min-h-11 rounded-[12px] border-border bg-card ps-9 dark:bg-card" />
        </div>
        <div {...phoneListSlot("chips")}>
          <ChipRow label={t("filterLabel")} labelHidden className="mx-0 px-0"
            chips={chips.map((key) => ({ id: key, label: t(key), active: view === key, onSelect: () => setView(key) }))} />
        </div>
        <p data-phone-count {...phoneListSlot("count")} className="sr-only">{t("count", { count: visible.length })}</p>
      </PhoneListHead>

      {visible.length > 0 ? (
        <ItemGroup data-calendar-list="" className="overflow-hidden rounded-2xl border bg-card divide-y divide-border/70">
          {visible.map((row) => {
            const Icon = icons[row.kind];
            const tone = row.kind === "event" ? "blue" : row.kind === "campaignTask" ? "orange" : "teal";
            const badgeTone = row.overdue ? "danger" : row.kind === "event" ? "info" : "neutral";
            const badgeLabel = row.overdue ? t("overdue") : row.kind === "event" ? (row.time ?? sheet.event) : sheet.today;
            return (
              <Item key={`${row.kind}-${row.id}`} role="listitem" size="sm" className="min-h-14 w-full flex-nowrap rounded-none border-0 p-0">
                <HomeRowSheet title={row.title} href={row.href} detail={row.meta} actions={focusActions(row, sheet)} data-home-sheet-row={row.kind}
                  className="min-h-14 w-full gap-3 px-3 py-2.5 text-left hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 outline-none transition-colors">
                  <ItemMedia><AppTile app={{ icon: Icon, tone }} className="size-9 rounded-[10px]" /></ItemMedia>
                  <ItemContent className="min-w-0 gap-0.5">
                    <ItemTitle className="w-full min-w-0 text-sm font-semibold"><span className="truncate">{row.title}</span></ItemTitle>
                    <ItemDescription className="truncate text-xs">{row.meta}</ItemDescription>
                  </ItemContent>
                  <ItemActions className="shrink-0 gap-1.5">
                    <StatusBadge tone={badgeTone} label={badgeLabel} dot={row.overdue} />
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  </ItemActions>
                </HomeRowSheet>
              </Item>
            );
          })}
        </ItemGroup>
      ) : (
        <EmptyState icon={CalendarDays} solid title={needle ? t("noMatch") : rows.length ? t("noneInView") : t("empty")} />
      )}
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
