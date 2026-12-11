/** Derived from Shadcn UI Kit item dashboard-dropdown2 (premium), registry retrieved 2026-12-04, approved 2026-12-03 (Harvest Mobile M3). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import Link from "next/link";
import { AlarmClock, CheckCheck, Clock, ListChecks } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useRequest } from "@/hooks/use-request";
import type { OverviewNotification } from "@/server/home-overview";
import { cn } from "@/lib/utils";

const icons = { task_assigned: ListChecks, task_due: Clock, task_overdue: AlarmClock } as const;

/**
 * The member's latest notifications on the phone Home: the kit's notification rows (icon, title, time and type, unread dot) in the prototype's
 * card, and "Mark all as read" under them. Reads and marks through the existing notification endpoint (the shell bell's), so both stay in step.
 */
export function HomeNotifications({ tenantId, initial }: { tenantId: string; initial: { items: OverviewNotification[]; unread: number } }) {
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
    <Card data-home-notifications className="gap-0 overflow-hidden rounded-2xl py-0 shadow-none">
      <NotificationRows tenantId={tenantId} items={items} />
      {error && <p role="alert" className="text-destructive border-t px-3.5 py-2 text-xs">{error}</p>}
      <div className={cn("flex justify-end px-1.5", items.length > 0 && "border-t")}>
        <Button variant="ghost" onClick={() => void markAllRead()} disabled={unread === 0 || busy} className="text-muted-foreground text-xs font-normal">
          {unread > 0 && <CheckCheck aria-hidden="true" />}
          {unread > 0 ? t("markAllRead") : t("allCaughtUp")}
        </Button>
      </div>
    </Card>
  );
}

/**
 * The kit's notification rows (icon, title, type and time, unread dot), shared by the phone Home card and the phone header bell's full-screen list.
 * A notice without a task is a recurring gift not recorded yet (manual giving): it opens Recurring gifts; a task notice opens my tasks.
 */
export function NotificationRows({ tenantId, items, onOpen }: { tenantId: string; items: OverviewNotification[]; onOpen?: () => void }) {
  const t = useTranslations("MinistryHome");
  const format = useFormatter(), now = useNow({ updateInterval: 60_000 });
  const href = `/workspaces/${tenantId}/crm/tasks?assignee=me&status=all`;
  return (
    <ul className="divide-y" data-notification-rows="">
      {items.map((item) => {
        const Icon = icons[item.kind] ?? ListChecks;
        const type = t(`notice.${item.kind}`, { actor: item.actorName ?? t("someone") });
        return (
          <li key={item.id}>
            <Link href={item.taskId === null ? `/workspaces/${tenantId}/giving/recurring` : href} onClick={onOpen} data-unread={item.unread ? "" : undefined} className="hover:bg-muted/50 relative flex min-h-[54px] items-center gap-[11px] px-3.5 py-[13px] outline-none transition-colors focus-visible:bg-muted/50">
              <Icon aria-hidden="true" className="text-muted-foreground size-[18px] shrink-0" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-sm leading-snug font-medium">{item.taskTitle}</p>
                <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  <span className="truncate">{type}</span>
                  <span aria-hidden className="bg-border size-1 shrink-0 rounded-full" />
                  {/* Server and browser clocks can read a second apart ("14 seconds ago"): the relative time may differ between the two renders. */}
                  <span className="shrink-0" suppressHydrationWarning>{format.relativeTime(new Date(item.createdAt), now)}</span>
                </div>
              </div>
              {item.unread && <span data-unread-dot className="bg-accent-sage size-[5px] shrink-0 rounded-full"><span className="sr-only">{t("unread")}</span></span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
