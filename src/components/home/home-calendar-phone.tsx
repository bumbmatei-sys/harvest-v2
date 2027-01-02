"use client";
import { useHydrated } from "@/hooks/use-hydrated";
import { useMediaQuery } from "@/hooks/use-media-query";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, CalendarPlus, CalendarSync, ChevronRight, ListChecks, ListPlus, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { EmptyState } from "@/components/empty-state";
import { ChipRow } from "@/components/discover/discover-chips";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneListHead, phoneListBody, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { recordChevron, recordDetail, recordList, recordRow, recordTile, recordTitle } from "@/components/phone-nav/record-row";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { completeTask, type FocusRow, type HomeSheetConfig } from "./home-focus";
import { HomeRowSheet, type RowAction } from "./home-row-sheet";

const kinds = ["events", "tasks"] as const;
type Kind = (typeof kinds)[number];

function focusActions(row: FocusRow, sheet: HomeSheetConfig): RowAction[] {
  const open: RowAction = { id: "open", label: sheet.open, href: row.href };
  if (row.kind !== "task") return [open];
  return [{ id: "complete", label: sheet.complete, primary: true, run: () => completeTask(sheet.tenantId, row.id) }, open];
}

/**
 * The Ministry Calendar on the unified phone (the reference's tool screen: search and ••• · chips · flat list): search, All / Recent chips, then what is
 * coming as record rows opening the existing row sheet. Events or Tasks only, Add event, Add task and "Connect calendar" are rows of •••. The Office calendar is mounted once: inline from
 * 1024px, and on a phone behind "Connect calendar" in the ••• sheet.
 */
export function HomeCalendarPhone({ rows, sheet, addEventHref, addTaskHref, calendar }: { rows: readonly FocusRow[]; sheet: HomeSheetConfig; addEventHref: string | null; addTaskHref: string | null; calendar: React.ReactNode }) {
  const t = useTranslations("MinistryHome.calendarTab"), shell = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false), panel = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(""), [view, setView] = useState<Kind | null>(null), [recent, setRecent] = useState(false);
  const needle = query.trim().toLowerCase();
  // The computer's calendar is not built on a phone: only once it is asked for there. The first page load carries it, as the server draws it.
  const wide = useMediaQuery("(min-width: 1024px)"), hydrated = useHydrated();
  const visible = useMemo(() => {
    const listed = rows.filter((row) => {
      if (view === "events" && row.kind !== "event") return false;
      if (view === "tasks" && row.kind === "event") return false;
      return !needle || row.title.toLowerCase().includes(needle);
    });
    return recent ? listed.sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")) : listed;
  }, [rows, view, needle, recent]);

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
      <PhoneListHead className="space-y-2.5">
        <h1 className="sr-only">{t("title")}</h1>
        <div {...phoneListSlot("lead")} className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("searchPlaceholder")} className="min-h-11 rounded-[12px] border-border bg-card ps-9 dark:bg-card" />
        </div>
        <div {...phoneListSlot("actions")} className="flex items-center gap-1.5">
            <PhoneMoreSheet title={t("title")} actions={[
              ...kinds.map((kind) => ({ id: kind, label: t(kind), icon: kind === "events" ? CalendarDays : ListChecks, checked: view === kind, onSelect: () => setView(view === kind ? null : kind) })),
              { id: "add", label: t("addEventLabel"), icon: CalendarPlus, href: addEventHref ?? undefined, hidden: !addEventHref },
              { id: "add-task", label: t("addTaskLabel"), icon: ListPlus, href: addTaskHref ?? undefined, hidden: !addTaskHref },
              { id: "connect", label: t("connect"), icon: CalendarSync, onSelect: () => setOpen(true) },
            ]} />
        </div>
        <div {...phoneListSlot("chips")}>
          <ChipRow label={t("filterLabel")} labelHidden className="mx-0 px-0"
            chips={[
              { id: "all", label: t("all"), active: view === null && !recent, onSelect: () => { setView(null); setRecent(false); } },
              { id: "recent", label: t("recent"), active: recent, onSelect: () => setRecent(true) },
              // The kind picked from •••, so it is visible; tapping it clears it.
              ...(view ? [{ id: view, label: t(view), active: true, removable: true, onSelect: () => setView(null) }] : []),
            ]} />
        </div>
        <p data-phone-count {...phoneListSlot("count")} className="sr-only">{t("count", { count: visible.length })}</p>
      <div {...phoneListBody} className="pt-0!">
      {visible.length > 0 ? (
        <ul data-calendar-list="" className={recordList}>
          {visible.map((row) => (
            <li key={`${row.kind}-${row.id}`}>
              <HomeRowSheet title={row.title} href={row.href} detail={row.meta} actions={focusActions(row, sheet)} data-home-sheet-row={row.kind} className={cn(recordRow, "flex items-center transition-colors")}>
                <ItemMedia><AppTile app={phoneAppPresentation("calendar")} className={recordTile} /></ItemMedia>
                <ItemContent className="min-w-0 flex-1 gap-0.5">
                  <ItemTitle className={recordTitle}>{row.title}</ItemTitle>
                  <ItemDescription className={cn(recordDetail, row.overdue && "text-destructive")}>{row.meta}</ItemDescription>
                </ItemContent>
                <ItemActions className="shrink-0"><ChevronRight aria-hidden="true" className={recordChevron} /></ItemActions>
              </HomeRowSheet>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState illustration={needle ? undefined : "emptyEvents"} icon={CalendarDays} solid title={needle ? t("noMatch") : rows.length ? t("noneInView") : t("empty")}
          action={!needle && !rows.length && addEventHref ? <Button asChild size="responsive"><Link href={addEventHref}>{t("addEventLabel")}</Link></Button> : undefined} />
      )}
      </div>
      </PhoneListHead>
    </div>
    {open && <div aria-hidden="true" className="fixed inset-0 z-50 bg-[var(--hv-shade)] lg:hidden" onClick={() => setOpen(false)} />}
    <div ref={panel} tabIndex={open ? -1 : undefined} role={open ? "dialog" : undefined} aria-modal={open ? true : undefined} aria-label={open ? t("connect") : undefined}
      className={cn(open ? "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-50 max-lg:h-[94dvh] max-lg:overflow-y-auto max-lg:rounded-t-[23px] max-lg:bg-[var(--hv-menu)] max-lg:px-4 max-lg:pt-3 max-lg:pb-[calc(24px+env(safe-area-inset-bottom))] outline-none" : "max-lg:hidden")}>
      {open && <div className="mb-2 flex items-center justify-between lg:hidden"><p className="text-xl font-[650] tracking-[-0.55px]">{t("connect")}</p>
        <button type="button" aria-label={shell("phoneBack")} onClick={() => setOpen(false)} className="relative flex size-11 items-center justify-center rounded-[12px] outline-none hover:bg-[var(--hv-icon-hover)] focus-visible:ring-[3px] focus-visible:ring-ring/50"><X aria-hidden="true" className="size-5" /></button></div>}
      {(!hydrated || wide || open) && calendar}
    </div>
  </>;
}
