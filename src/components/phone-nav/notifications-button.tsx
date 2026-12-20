/** Harvest-owned composition, no kit code of its own: the round button is button-group15's PhoneRoundButton (approved 2026-12-01), the unread dot is indicator1 (approved 2026-12-03), the rows and the delivery menu are dashboard-dropdown2 (approved 2026-12-03, through NotificationRows), the All and Unread pills are product-list5's ChipRow (approved 2026-11-27) and the frame is the shared right Sheet with PhoneDetailHeader. Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlarmClock, Bell, CheckCheck, Settings } from "lucide-react";
import { useTaskNotifications } from "@/hooks/use-task-notifications";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { NotificationRows } from "@/components/home/home-notifications";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { PhoneDetailHeader } from "./detail-header";
import { PhoneRoundButton } from "./create-button";

// The bell's animated dot needs motion, which nothing else in the shell does: it loads as its own chunk (Phase 8 speed), still rendered on the server.
const NotificationsBell = dynamic(() => import("./notifications-bell").then((module) => module.NotificationsBell), { loading: () => null });

const OPEN_NOTIFICATIONS = "hv:open-notifications";
/** Opens the member's notifications screen from elsewhere in the shell (the account sheet's Notifications row). */
export function requestNotifications() { window.dispatchEvent(new Event(OPEN_NOTIFICATIONS)); }

/**
 * The phone header's bell (founder, 10 Dec 2026; the prototype's round bell with a dot when something is unread), between the section pills and the
 * search. It opens the member's notifications full screen: All and Unread pills, the unread count with Mark all as read, the overdue line and the rows;
 * the due and overdue reminder switches sit in the top bar's settings menu (the kit's delivery menu). It reads and marks through the same notification
 * routes as the desktop bell and the phone Home, so all three stay in step. Phones only; desktop keeps its own bell.
 */
export function PhoneNotifications({ tenantId }: { tenantId: string }) {
  const t = useTranslations("Tasks"), p = useTranslations("ComponentsAppShell");
  const pathname = usePathname();
  const [open, setOpen] = useState(false), [filter, setFilter] = useState<"all" | "unread">("all");
  useEffect(() => { const show = () => setOpen(true); window.addEventListener(OPEN_NOTIFICATIONS, show); return () => window.removeEventListener(OPEN_NOTIFICATIONS, show); }, []);
  // Refresh on navigation, as the desktop bell, so the dot follows assignments made elsewhere in the app.
  const { data, error, load, markAll, setPreference } = useTaskNotifications(tenantId, pathname);
  const unread = data?.unread ?? 0, overdue = data?.overdue ?? 0;
  const items = useMemo(() => (data?.items ?? []).filter((item) => filter === "all" || !item.readAt).map((item) => ({
    id: item.id, kind: item.kind, taskId: item.givingReminder ? null : item.taskId, taskTitle: item.taskTitle, actorName: item.actorName, createdAt: item.createdAt, unread: !item.readAt,
  })), [data, filter]);
  const close = () => setOpen(false);
  const settings = data ? <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild><PhoneRoundButton label={p("notificationSettings")} data-notification-settings=""><Settings aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56">
      <DropdownMenuLabel className="text-xs text-muted-foreground">{p("notificationReminders")}</DropdownMenuLabel>
      <DropdownMenuSeparator />
      {(["due", "overdue"] as const).map((key) => <DropdownMenuCheckboxItem key={key} className="min-h-11" checked={data.preferences[key]} onSelect={(event) => event.preventDefault()}
        onCheckedChange={(value) => void setPreference(key, value === true)}>{t(key === "due" ? "notifyDue" : "notifyOverdue")}</DropdownMenuCheckboxItem>)}
    </DropdownMenuContent>
  </DropdownMenu> : undefined;

  return <Sheet open={open} onOpenChange={(value) => { setOpen(value); if (value) void load(); }}>
    <PhoneRoundButton plain label={unread ? t("notificationsUnread", { count: unread }) : t("notifications")} data-phone-notifications="" className="ms-auto lg:hidden"
      onClick={() => { setOpen(true); void load(); }}>
      <NotificationsBell unread={unread > 0} />
    </PhoneRoundButton>
    <SheetContent side="right" showCloseButton={false} aria-describedby={undefined} className="w-full gap-3 pt-0 sm:max-w-none" data-phone-notifications-page="">
      <SheetTitle className="sr-only">{t("notifications")}</SheetTitle>
      <PhoneDetailHeader title={t("notifications")} backLabel={p("phoneNotificationsBack")} onBack={close} action={settings} />
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <ChipRow label={p("notificationFilter")} labelHidden className="mx-0 px-0" chips={(["all", "unread"] as const).map((value) => ({
          id: value, label: value === "all" ? p("notificationAll") : t("unread"), active: filter === value, onSelect: () => setFilter(value),
          count: value === "unread" && unread ? unread : undefined }))} />
        <div className="flex min-h-11 items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground" data-phone-count="">{p("notificationUnreadCount", { count: unread })}</p>
          {unread > 0 && <Button type="button" variant="ghost" className="min-h-11 text-xs font-normal text-muted-foreground" onClick={() => void markAll()}><CheckCheck aria-hidden="true" />{p("notificationMarkAll")}</Button>}
        </div>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        {/* Inside the notifications panel: nested card stays flat. */}
        {overdue > 0 && <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-none">
          <Link href={`/workspaces/${tenantId}/crm/tasks?due=overdue`} onClick={close} data-overdue-link="" className="flex min-h-[54px] items-center gap-[11px] px-3.5 py-[13px] text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50">
            <AlarmClock aria-hidden="true" className="size-[18px] shrink-0 text-warning" /><span className="min-w-0 flex-1">{t("youHaveOverdue", { count: overdue })}</span>
          </Link>
        </Card>}
        {data && (items.length ? <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-none"><NotificationRows tenantId={tenantId} items={items} onOpen={close} /></Card>
          : <div role="status"><EmptyState icon={Bell} size="compact" title={t("noNotifications")} /></div>)}
        <div className="flex justify-center"><Button asChild variant="ghost" className="min-h-11 text-xs text-muted-foreground"><Link href={`/workspaces/${tenantId}/crm/tasks`} onClick={close}>{t("openMyTasks")}</Link></Button></div>
      </div>
    </SheetContent>
  </Sheet>;
}
