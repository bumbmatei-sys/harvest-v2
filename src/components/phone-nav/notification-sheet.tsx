/** Harvest-owned composition, no kit code of its own: the shared PhoneSheet, the app tiles and the founder's navigation reference's notification rows. Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { CheckCheck, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppTile, type DockApp } from "./app-dock";
import { PhoneSheet, PhoneSheetContent } from "./phone-sheet";

export type NotificationRow = {
  id: string; title: string; /** What happened or where; the time follows it. */ detail: string; createdAt: string; unread: boolean; href: string;
  icon: DockApp["icon"]; tone: DockApp["tone"];
};

/**
 * The bell's bottom sheet, the same in the personal and the ministry app (founder's navigation reference): 80% of the screen, coloured tiles, a
 * title and a muted line per row, a dot on what is unread, the count with "Mark all as read", and each row opening what it is about.
 */
export function NotificationSheet({ open, onOpenChange, rows, unread, onMarkAll, busy, error, onRetry, tools, top, footer, empty }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  /** Null while the first read is under way. */ rows: readonly NotificationRow[] | null;
  unread: number; onMarkAll: () => void; busy?: boolean; error?: string;
  /** Set when nothing could be read: the sheet then offers to try again and claims no count. */ onRetry?: () => void;
  /** The app's own controls beside the count (the ministry's filter and reminder switches). */ tools?: React.ReactNode;
  top?: React.ReactNode; footer?: React.ReactNode; empty: React.ReactNode;
}) {
  const t = useTranslations("ComponentsAppShell");
  const format = useFormatter(), now = useNow({ updateInterval: 60_000 });
  return <PhoneSheet open={open} onOpenChange={onOpenChange}>
    <PhoneSheetContent title={t("phoneNotificationsRow")} closeLabel={t("notificationClose")} className="h-[80dvh]" data-phone-notifications-page="">
      <div className="flex min-h-11 shrink-0 items-center gap-1">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground" role="status" data-phone-count="">{rows ? t("notificationUnreadCount", { count: unread }) : onRetry ? null : t("notificationLoading")}</p>
        {unread > 0 && <Button type="button" variant="ghost" className="min-h-11 px-2 text-xs font-normal text-muted-foreground" disabled={busy} onClick={onMarkAll}><CheckCheck aria-hidden="true" />{t("notificationMarkAll")}</Button>}
        {tools}
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {onRetry && <Button type="button" variant="outline" className="mt-2 min-h-11 w-fit shrink-0" onClick={onRetry}>{t("notificationRetry")}</Button>}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {top}
        {rows && (rows.length ? <ul data-notification-rows="">
          {rows.map((row) => <li key={row.id}>
            <Link href={row.href} prefetch={false} onClick={() => onOpenChange(false)} data-unread={row.unread ? "" : undefined} className="flex min-h-14 items-center gap-[11px] py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset">
              <AppTile app={row} className="size-[37px] rounded-[11px]" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm font-medium leading-snug">{row.title}</span>
                {/* Server and browser clocks can read a second apart, so the relative time may differ between renders. */}
                <span className="mt-0.5 flex min-w-0 gap-1 text-xs text-muted-foreground"><span className="truncate">{row.detail}</span><span className="shrink-0 whitespace-nowrap" suppressHydrationWarning>{t("notificationWhen", { when: format.relativeTime(new Date(row.createdAt), now) })}</span></span>
              </span>
              {row.unread && <span data-unread-dot="" className="size-[7px] shrink-0 rounded-full bg-[var(--hv-blue)]"><span className="sr-only">{t("notificationUnreadOne")}</span></span>}
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>)}
        </ul> : empty)}
        {footer}
      </div>
    </PhoneSheetContent>
  </PhoneSheet>;
}
