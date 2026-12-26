/** Derived from Shadcn UI Kit item dashboard-dropdown2 (premium), registry retrieved 2026-12-04, approved 2026-12-03 (Harvest Mobile M3). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { churchListingHref } from "@/lib/church-listing-href";
import * as React from "react";
import Link from "next/link";
import { AlarmClock, CheckCheck, ChevronRight, Clock, ListChecks, type LucideIcon, Church } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useRequest } from "@/hooks/use-request";
import type { OverviewNotification } from "@/server/home-overview";
import { cn } from "@/lib/utils";
import { HomeRowSheet, type RowAction } from "./home-row-sheet";

const icons = { task_assigned: ListChecks, task_due: Clock, task_overdue: AlarmClock } as const;

/**
 * The member's latest notifications on the phone Home: the kit's notification rows (icon, title, time and type, unread dot) in the prototype's
 * card, and "Mark all as read" under them. Reads and marks through the existing notification endpoint (the shell bell's), so both stay in step.
 */
export function HomeNotifications({ tenantId, initial, sheets, listing }: { tenantId: string; initial: { items: OverviewNotification[]; unread: number }; /** The church listing waiting for its owner, first in the list. */ listing?: { hidden: boolean; since: string }; /** The unified phone: a tap opens a sheet (Open, Mark as read). */ sheets?: boolean }) {
  const t = useTranslations("MinistryHome");
  const request = useRequest();
  const [items, setItems] = React.useState(initial.items);
  const [unread, setUnread] = React.useState(initial.unread);
  const [busy, setBusy] = React.useState(false), [error, setError] = React.useState("");

  async function markAllRead() {
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/crm/notifications`, { method: "POST", body: { ids: "all" } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setItems((prev) => prev.map((item) => ({ ...item, unread: false })));
    setUnread(0);
  }

  return (
    <Card data-home-notifications className="gap-0 overflow-hidden rounded-2xl py-0 [[data-unified-phone]_&]:max-lg:rounded-[17px]">
      {listing && <ul className={cn(items.length > 0 && "border-b")} data-home-listing={listing.hidden ? "hidden" : "due"}>
        <NoticeRow href={churchListingHref(`/workspaces/${tenantId}`)} icon={Church} title={t(listing.hidden ? "listing.hidden" : "listing.due")} type={t("listing.type")} createdAt={listing.since} unread={false} />
      </ul>}
      <NotificationRows tenantId={tenantId} items={items} sheets={sheets} />
      {error && <p role="alert" className="text-destructive border-t px-3.5 py-2 text-xs">{error}</p>}
      {!(listing && unread === 0) && <div className={cn("flex justify-end px-1.5 [[data-unified-phone]_&]:max-lg:hidden", items.length > 0 && "border-t")}>
        <Button variant="ghost" onClick={() => void markAllRead()} disabled={unread === 0 || busy} className="text-muted-foreground text-xs font-normal">
          {unread > 0 && <CheckCheck aria-hidden="true" />}
          {unread > 0 ? t("markAllRead") : t("allCaughtUp")}
        </Button>
      </div>}
    </Card>
  );
}

/**
 * The kit's notification rows (icon, title, type and time, unread dot), shared by the phone Home card and the phone header bell's full-screen list.
 * A notice without a task is a recurring gift not recorded yet (manual giving): it opens Recurring gifts; a task notice opens my tasks.
 */
export function NotificationRows({ tenantId, items, onOpen, sheets }: { tenantId: string; items: OverviewNotification[]; onOpen?: () => void; sheets?: boolean }) {
  const t = useTranslations("MinistryHome");
  const href = `/workspaces/${tenantId}/crm/tasks?assignee=me&status=all`;
  return (
    <ul className="divide-y" data-notification-rows="">
      {items.map((item) => (
        <NoticeRow key={item.id} href={item.taskId === null ? `/workspaces/${tenantId}/giving/recurring` : href} onOpen={onOpen} tile={item.kind === "task_assigned" ? "violet" : "sand"} actions={sheets ? noticeActions(tenantId, item, item.taskId === null ? `/workspaces/${tenantId}/giving/recurring` : href, t("open"), t("markRead")) : undefined} icon={icons[item.kind] ?? ListChecks}
          title={item.taskTitle} type={t(`notice.${item.automatic ? "task_made" : item.kind}`, { actor: item.actorName ?? t("someone") })} createdAt={item.createdAt} unread={item.unread} />
      ))}
    </ul>
  );
}

/**
 * One notification row of the kit's list (icon, title, type and time, unread dot) as a link. The ministry rows above and the personal Home's
 * community notifications draw through it, so the row is written once.
 */
export function NoticeRow({ href, icon: Icon, title, type, createdAt, unread, onOpen, media, actions, tile }: {
  tile?: "sand" | "violet";
  href: string; /** Opens a sheet with these actions instead of following `href` (the unified phone Home). */ actions?: readonly RowAction[]; icon: LucideIcon; title: string; type: string; createdAt: string; unread: boolean; onOpen?: () => void;
  /** Drawn instead of the kind icon (the free app's notices show who it was from, FA-8). */ media?: React.ReactNode;
}) {
  const t = useTranslations("MinistryHome");
  const format = useFormatter(), now = useNow({ updateInterval: 60_000 });
  const rowClass = "hover:bg-muted/50 relative flex min-h-[54px] items-center gap-[11px] px-3.5 py-[13px] outline-none transition-colors focus-visible:bg-muted/50";
  const Row = (children: React.ReactNode) => actions
    ? <HomeRowSheet title={title} href={href} detail={type} actions={actions} data-unread={unread ? "" : undefined} data-home-sheet-row="notice" className={rowClass}>{children}</HomeRowSheet>
    : <Link href={href} onClick={onOpen} data-unread={unread ? "" : undefined} className={rowClass}>{children}</Link>;
  return (
    <li>
      {Row(<>
        {media ?? (actions ? <span aria-hidden="true" className={cn("grid size-9 shrink-0 place-items-center rounded-xl", tile === "sand" ? "bg-[color-mix(in_srgb,var(--accent-sand)_16%,transparent)] text-accent-sand" : "bg-[color-mix(in_srgb,var(--accent-violet)_16%,transparent)] text-accent-violet")}><Icon className="size-[18px]" /></span> : <Icon aria-hidden="true" className="text-muted-foreground size-[18px] shrink-0" />)}
        <div className="min-w-0 flex-1 space-y-1">
          <p className={cn("truncate text-sm leading-snug font-medium", actions && "font-[550]")}>{title}</p>
          <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <span className="truncate">{type}</span>
            <span aria-hidden className="bg-border size-1 shrink-0 rounded-full" />
            {/* Server and browser clocks can read a second apart ("14 seconds ago"): the relative time may differ between the two renders. */}
            <span className="shrink-0" suppressHydrationWarning>{now.getTime() - Date.parse(createdAt) < 60_000 ? t("justNow") : format.relativeTime(new Date(createdAt), now)}</span>
          </div>
        </div>
        {unread && <span data-unread-dot className={cn("bg-accent-sage size-[5px] shrink-0 rounded-full", actions && "max-lg:hidden")}><span className="sr-only">{t("unread")}</span></span>}
        {actions && <ChevronRight aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />}
      </>)}
    </li>
  );
}

/** Open the notice's target, or mark just this notice read through the bell's own endpoint. */
function noticeActions(tenantId: string, item: OverviewNotification, href: string, open: string, markRead: string): RowAction[] {
  return [{ id: "open", label: open, href }, { id: "read", label: markRead, run: async () => (await fetch(`/api/workspaces/${tenantId}/crm/notifications`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: [item.id] }) })).ok }];
}
