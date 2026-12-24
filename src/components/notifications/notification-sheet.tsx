/** Harvest-owned composition, no kit code of its own: the shared PhoneSheet on phones, the shared Sheet from the right from 1024px, the app tiles and the founder's navigation reference's notification rows. Started on claude/match-2-notifications. Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { Bell, CheckCheck, ChevronRight, X } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { AppTile, type DockApp } from "@/components/phone-nav/app-dock";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";

export type NotificationRow = {
  id: string; title: string; /** What happened; the time follows it. */ detail: string; createdAt: string; unread: boolean; href: string;
  icon: DockApp["icon"]; tone: DockApp["tone"]; /** Called as the row is opened (marking it read). */ onOpen?: () => void;
  /** A recurring gift's due date, when the row is about one not recorded yet. */ givingDue?: string;
};

/** The rows grouped by day (Today, Yesterday, then the date), newest first: the sheet's list and the personal Notifications page. */
export function NotificationDays({ rows, onPick }: { rows: readonly NotificationRow[]; /** Called after a row is chosen (the sheet closes). */ onPick?: () => void }) {
  const t = useTranslations("Notifications");
  const format = useFormatter(), now = useNow({ updateInterval: 60_000 });
  const day = (value: string) => new Date(value).toDateString();
  const heading = (value: string) => day(value) === now.toDateString() ? t("today") : day(value) === new Date(now.getTime() - 86_400_000).toDateString() ? t("yesterday")
    : format.dateTime(new Date(value), { weekday: "long", month: "long", day: "numeric" });
  const when = (value: string) => now.getTime() - Date.parse(value) < 60_000 ? t("justNow") : format.relativeTime(new Date(value), now);
  const days: { key: string; rows: NotificationRow[] }[] = [];
  for (const row of rows ?? []) { const key = day(row.createdAt); if (days.at(-1)?.key === key) days.at(-1)!.rows.push(row); else days.push({ key, rows: [row] }); }
  return <>
        {days.map((group) => <section key={group.key} aria-label={heading(group.rows[0].createdAt)}>
      <h3 className="pt-3 pb-1 text-xs font-medium text-muted-foreground" suppressHydrationWarning>{heading(group.rows[0].createdAt)}</h3>
      <ul data-notification-rows="">
        {group.rows.map((row) => <li key={row.id}>
          <Link href={row.href} prefetch={false} onClick={() => { row.onOpen?.(); onPick?.(); }} data-unread={row.unread ? "" : undefined} data-giving-reminder={row.givingDue}
            className="flex min-h-14 items-center gap-[11px] py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset">
            <AppTile app={row} className="size-[37px] rounded-[11px]" />
            <span className="min-w-0 flex-1">
              <span className={row.unread ? "line-clamp-2 text-sm font-semibold leading-snug" : "line-clamp-2 text-sm leading-snug"}>{row.title}</span>
              <span className="mt-0.5 flex min-w-0 flex-wrap gap-x-1 text-xs text-muted-foreground"><span className="break-words">{row.detail}</span><span className="shrink-0 whitespace-nowrap before:me-1 before:content-['·']" suppressHydrationWarning>{when(row.createdAt)}</span></span>
            </span>
            {row.unread && <span data-unread-dot="" className="size-[7px] shrink-0 rounded-full bg-[var(--hv-blue)]"><span className="sr-only">{t("unread")}</span></span>}
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>)}
      </ul>
    </section>)}
  </>;
}

/**
 * Every bell's sheet, the same everywhere: a count with "Mark all as read", then the rows grouped by day, a dot on what is unread, each row opening
 * what it is about. The page behind stays where it was, so Back from the opened record returns there.
 */
export function NotificationSheet({ open, onOpenChange, rows, unread, onMarkAll, error, onRetry, tools, top, empty }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  /** Null while the first read is under way. */ rows: readonly NotificationRow[] | null;
  unread: number; onMarkAll: () => void; error?: string;
  /** Set when nothing could be read: the sheet then offers to try again and claims no count. */ onRetry?: () => void;
  /** The app's own controls beside the count. */ tools?: React.ReactNode; top?: React.ReactNode; empty: string;
}) {
  const t = useTranslations("Notifications");
  const narrow = useIsMobile();
  const body = <>
      <div className="flex min-h-11 shrink-0 items-center gap-1">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground" role="status" data-phone-count="">{rows ? t("unreadCount", { count: unread }) : onRetry ? null : t("loading")}</p>
        {unread > 0 && <Button type="button" variant="ghost" className="min-h-11 px-2 text-xs font-normal text-muted-foreground" onClick={onMarkAll}><CheckCheck aria-hidden="true" />{t("markAll")}</Button>}
        {tools}
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {onRetry && <Button type="button" variant="outline" className="mt-2 min-h-11 w-fit shrink-0" onClick={onRetry}>{t("retry")}</Button>}
      <div className="min-h-0 flex-1 overflow-y-auto pb-[calc(16px+env(safe-area-inset-bottom))] lg:pb-0">
        {top}
        {rows && rows.length === 0 && <div data-notifications-empty=""><EmptyState icon={Bell} illustration="emptyList" size="compact" headingLevel={2} title={empty} /></div>}
        <NotificationDays rows={rows ?? []} onPick={() => onOpenChange(false)} />
      </div>
  </>;
  // From 1024px the list is scanned beside the page, so it is a full-height panel from the right over an undimmed page: a recorded exception to
  // "sheets are centred dialogs from 1024px" (orchestrator, 23 Dec 2026). Esc and a click outside close it.
  if (!narrow) return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent side="right" showCloseButton={false} aria-describedby={undefined} overlayClassName="bg-transparent" className="w-[420px] gap-2 px-5 pt-4 pb-4 sm:max-w-[420px]" data-phone-notifications-page="">
      {/* The close button is in the title's row, so the two line up. */}
      <div className="flex min-h-11 shrink-0 items-center justify-between gap-2">
        <SheetTitle className="text-base">{t("title")}</SheetTitle>
        <SheetClose asChild><Button type="button" variant="ghost" size="icon" className="-me-2 size-11" aria-label={t("close")}><X aria-hidden="true" className="size-5" /></Button></SheetClose>
      </div>
      {body}
    </SheetContent>
  </Sheet>;
  return <PhoneSheet open={open} onOpenChange={onOpenChange}>
    <PhoneSheetContent title={t("title")} closeLabel={t("close")} className="h-[80dvh] pb-0" data-phone-notifications-page="">
      {body}
    </PhoneSheetContent>
  </PhoneSheet>;
}
