/** Harvest-owned composition, no kit code of its own: the round button is button-group15's PhoneRoundButton (approved 2026-12-01), the unread dot is indicator1 (approved 2026-12-03), the delivery menu is dashboard-dropdown2 (approved 2026-12-03), the sheet is the shared NotificationSheet. Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlarmClock, Bell, ChevronRight, Clock, Ellipsis, Gift, ListChecks } from "lucide-react";
import { useTaskNotifications } from "@/hooks/use-task-notifications";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AppTile } from "./app-dock";
import { PhoneRoundButton } from "./create-button";
import { NotificationSheet, type NotificationRow } from "./notification-sheet";

// The bell's animated dot needs motion, which nothing else in the shell does: it loads as its own chunk (Phase 8 speed), still rendered on the server.
const NotificationsBell = dynamic(() => import("./notifications-bell").then((module) => module.NotificationsBell), { loading: () => null });

const OPEN_NOTIFICATIONS = "hv:open-notifications";
const look = { task_assigned: { icon: ListChecks, tone: "violet" }, task_due: { icon: Clock, tone: "orange" }, task_overdue: { icon: AlarmClock, tone: "rose" }, giving_reminder: { icon: Gift, tone: "green" } } as const;
/** Opens the member's notifications screen from elsewhere in the shell (the account sheet's Notifications row). */
export function requestNotifications() { window.dispatchEvent(new Event(OPEN_NOTIFICATIONS)); }

/**
 * The phone header's bell: a round bell with a dot when something is unread, opening the shared notifications sheet. The sheet's ••• holds "Unread
 * only" and the due and overdue reminder switches; the overdue line leads the rows. It reads and marks through the same notification routes as the
 * desktop bell and the phone Home, so all three stay in step. Phones only; desktop keeps its own bell.
 */
export function PhoneNotifications({ tenantId }: { tenantId: string }) {
  const t = useTranslations("Tasks"), p = useTranslations("ComponentsAppShell"), home = useTranslations("MinistryHome");
  const pathname = usePathname();
  const [open, setOpen] = useState(false), [unreadOnly, setUnreadOnly] = useState(false);
  useEffect(() => { const show = () => setOpen(true); window.addEventListener(OPEN_NOTIFICATIONS, show); return () => window.removeEventListener(OPEN_NOTIFICATIONS, show); }, []);
  // Refresh on navigation, as the desktop bell, so the dot follows assignments made elsewhere in the app.
  const { data, error, load, markAll, setPreference } = useTaskNotifications(tenantId, pathname);
  const unread = data?.unread ?? 0, overdue = data?.overdue ?? 0;
  const close = () => setOpen(false);
  const tools = data ? <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11 text-muted-foreground" aria-label={p("notificationSettings")} data-notification-settings=""><Ellipsis aria-hidden="true" className="size-5" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56">
      <DropdownMenuCheckboxItem className="min-h-11" checked={unreadOnly} onCheckedChange={(value) => setUnreadOnly(value === true)}>{p("notificationShowUnread")}</DropdownMenuCheckboxItem>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="text-xs text-muted-foreground">{p("notificationReminders")}</DropdownMenuLabel>
      {(["due", "overdue"] as const).map((key) => <DropdownMenuCheckboxItem key={key} className="min-h-11" checked={data.preferences[key]} onSelect={(event) => event.preventDefault()}
        onCheckedChange={(value) => void setPreference(key, value === true)}>{t(key === "due" ? "notifyDue" : "notifyOverdue")}</DropdownMenuCheckboxItem>)}
    </DropdownMenuContent>
  </DropdownMenu> : undefined;
  const rows: NotificationRow[] | null = data ? data.items.filter((item) => !unreadOnly || !item.readAt).map((item) => ({
    id: item.id, title: item.taskTitle, createdAt: item.createdAt, unread: !item.readAt,
    detail: home(`notice.${item.kind}`, { actor: item.actorName ?? home("someone") }),
    // A notice without a task is a recurring gift not recorded yet (manual giving): it opens Recurring gifts; a task notice opens my tasks.
    href: item.givingReminder || item.taskId === null ? `/workspaces/${tenantId}/giving/recurring` : `/workspaces/${tenantId}/crm/tasks?assignee=me&status=all`,
    ...look[item.givingReminder ? "giving_reminder" : item.kind],
  })) : null;

  return <>
    <PhoneRoundButton plain label={unread ? t("notificationsUnread", { count: unread }) : t("notifications")} data-phone-notifications="" className="ms-auto lg:hidden"
      onClick={() => { setOpen(true); void load(); }}>
      <NotificationsBell unread={unread > 0} />
    </PhoneRoundButton>
    <NotificationSheet open={open} onOpenChange={(value) => { setOpen(value); if (value) void load(); }} rows={rows} unread={unread} onMarkAll={() => void markAll()} error={error} onRetry={error && !data ? () => void load() : undefined} tools={tools}
      top={overdue > 0 && <Link href={`/workspaces/${tenantId}/crm/tasks?due=overdue`} onClick={close} data-overdue-link="" className="flex min-h-14 items-center gap-[11px] py-2 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset">
        <AppTile app={{ icon: AlarmClock, tone: "rose" }} className="size-[37px] rounded-[11px]" /><span className="min-w-0 flex-1">{t("youHaveOverdue", { count: overdue })}</span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </Link>}
      footer={<div className="flex justify-center"><Button asChild variant="ghost" className="min-h-11 text-xs text-muted-foreground"><Link href={`/workspaces/${tenantId}/crm/tasks`} onClick={close}>{t("openMyTasks")}</Link></Button></div>}
      empty={<EmptyState icon={Bell} size="compact" title={t("noNotifications")} />} />
  </>;
}
