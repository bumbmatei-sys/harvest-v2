/** Harvest-owned composition: the shared NotificationSheet over the ministry's list, with the due and overdue switches. Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { AlarmClock, AtSign, Building2, CalendarDays, Clock, Ellipsis, FileText, Gift, ListChecks, Radio, Send, Share2, UserCheck, UserX } from "lucide-react";
import { useTaskNotifications } from "@/hooks/use-task-notifications";
import type { DockApp } from "@/components/phone-nav/app-dock";
import { Button } from "@/components/ui/button";
import type { FeedItem } from "@/lib/notification-feed";
import { NoticeKindSheet } from "./notice-kind-switches";
import { NotificationSheet, type NotificationRow } from "./notification-sheet";
import { useMinistryFeed } from "./use-ministry-feed";

function look(item: FeedItem): { icon: DockApp["icon"]; tone: DockApp["tone"] } {
  if (item.kind === "task_overdue") return { icon: AlarmClock, tone: "rose" };
  if (item.kind === "task_due") return { icon: Clock, tone: "orange" };
  if (item.kind === "live_reminder") return { icon: Radio, tone: "rose" };
  if (item.kind === "serving_accepted") return { icon: UserCheck, tone: "green" };
  if (item.kind === "serving_declined" || item.kind === "serving_unavailable") return { icon: UserX, tone: "rose" };
  if (item.source === "automation") return { icon: AlarmClock, tone: "rose" };
  const bySource = { task: { icon: ListChecks, tone: "violet" }, giving: { icon: Gift, tone: "green" }, roster: { icon: CalendarDays, tone: "orange" }, ownership: { icon: Building2, tone: "violet" },
    doc: { icon: FileText, tone: "violet" }, social: { icon: Share2, tone: "orange" }, referral: { icon: Send, tone: "green" }, community: { icon: AtSign, tone: "violet" }, event: { icon: CalendarDays, tone: "orange" }, file: { icon: FileText, tone: "rose" }, booking: { icon: CalendarDays, tone: "violet" }, plan: { icon: Gift, tone: "orange" } } as const;
  return bySource[item.source];
}

/**
 * The ministry's bell and its sheet, the same on a phone and on a desktop: `open` and the trigger are the caller's, so each header keeps its own
 * button. `useMinistryBell` reads the list once per header for the dot.
 */
export function useMinistryBell(tenantId: string, open: boolean, onOpenChange: (open: boolean) => void) {
  const t = useTranslations("Notifications"), tasks = useTranslations("Tasks"), format = useFormatter();
  const pathname = usePathname();
  const feed = useMinistryFeed(tenantId, pathname);
  const reminders = useTaskNotifications(tenantId, pathname);
  const overdue = reminders.data?.overdue ?? 0;
  const actor = (item: FeedItem) => item.actorName ?? t("someone");
  const rows: NotificationRow[] | null = feed.items && feed.items.map((item) => ({
    id: `${item.source}-${item.id}`, createdAt: item.createdAt, unread: item.unread, href: item.href, onOpen: () => feed.read(item), ...look(item), givingDue: item.source === "giving" ? item.subject ?? undefined : undefined,
    title: item.source === "giving" || item.source === "plan" || item.source === "automation" ? t(`titles.${item.source}`) : item.subject ?? t(`titles.${item.source as "ownership" | "social" | "referral" | "roster" | "booking"}`),
    detail: t(`kinds.${item.automatic ? "task_made" : item.kind}`, { actor: actor(item),
      // The Free plan's notices carry a plain day; it reads as "Dec 26".
      date: item.source === "plan" && item.subject ? format.dateTime(new Date(item.subject), { month: "short", day: "numeric", timeZone: "UTC" }) : item.subject ?? "" }),
  }));
  const [settings, setSettings] = useState(false);
  const tools = <Button type="button" variant="ghost" size="icon" className="size-11 text-muted-foreground" aria-label={t("settings")} onClick={() => setSettings(true)} data-notification-settings=""><Ellipsis aria-hidden="true" className="size-5" /></Button>;
  const sheet = <><NotificationSheet open={open} onOpenChange={onOpenChange} rows={rows} unread={feed.unread} onMarkAll={() => void feed.readAll()} error={feed.error || reminders.error}
    onRetry={feed.error && !feed.items ? () => void feed.load() : undefined} tools={tools} empty={t("empty")}
    top={overdue > (feed.items?.filter((item) => item.kind === "task_overdue").length ?? overdue) && <Link href={`/workspaces/${tenantId}/crm/tasks?assignee=me&due=overdue`} onClick={() => onOpenChange(false)} data-overdue-link="" className="flex min-h-12 items-center gap-2 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset">
      <AlarmClock aria-hidden="true" className="size-4 text-warning" />{tasks("youHaveOverdue", { count: overdue })}</Link>} />
    <NoticeKindSheet tenantId={tenantId} open={settings} onOpenChange={setSettings} onSaved={() => { void feed.load(); void reminders.load(); }} /></>;
  return { unread: feed.unread, sheet, load: feed.load };
}
