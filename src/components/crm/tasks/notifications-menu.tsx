"use client";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Bell } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMinistryTimeZone } from "@/components/crm/ministry-time-zone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useTaskNotifications } from "@/hooks/use-task-notifications";

/**
 * Bounded in-app notifications (CRM-05): tasks assigned to me, plus a count of my
 * overdue tasks computed on read. Not the full notification centre (PRD §24).
 */
export function NotificationsMenu({ tenantId }: { tenantId: string }) {
  const t = useTranslations("Tasks");
  const format = useFormatter(), timeZone = useMinistryTimeZone();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // Refresh on navigation, so the badge follows assignments made elsewhere in the app (up to 30 s late: page changes reuse a recent read; opening the bell reads fresh).
  const { data, error, load, markAll, setPreference } = useTaskNotifications(tenantId, pathname);
  const unread = data?.unread ?? 0, overdue = data?.overdue ?? 0;
  const label = unread ? t("notificationsUnread", { count: unread }) : t("notifications");
  return <Popover open={open} onOpenChange={(value) => { setOpen(value); if (value) void load(); }}>
    <PopoverTrigger asChild><Button variant="ghost" size="icon-responsive" className="relative" aria-label={label}>
      <Bell aria-hidden="true" />{unread > 0 && <span aria-hidden="true" className="absolute top-1 right-1 size-2 rounded-full bg-primary" />}
    </Button></PopoverTrigger>
    <PopoverContent align="end" aria-label={t("notifications")} className="w-[min(22rem,calc(100vw-2rem))] p-0">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <p className="text-sm font-medium">{t("notifications")}</p>
        {unread > 0 && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void markAll()}>{t("markAllRead")}</Button>}
      </div>
      {error && <p role="alert" className="px-3 py-2 text-xs text-destructive">{error}</p>}
      {overdue > 0 && <Link href={`/workspaces/${tenantId}/crm/tasks?due=overdue`} onClick={() => setOpen(false)} className="flex items-center justify-between gap-2 border-b px-3 py-2 text-sm hover:bg-muted">
        <span>{t("youHaveOverdue", { count: overdue })}</span><Badge variant="secondary" className="bg-warning-tint text-warning">{t("overdue")}</Badge></Link>}
      {data && data.items.length === 0 && overdue === 0 && <p className="px-3 py-6 text-center text-xs text-muted-foreground">{t("noNotifications")}</p>}
      {data && data.items.length > 0 && <ScrollArea viewportClassName="max-h-80 [&>div]:!block"><ul aria-label={t("notifications")}>{data.items.map((item) => <li key={item.id}>
        <Link href={item.givingReminder ? `/workspaces/${tenantId}/giving/recurring` : `/workspaces/${tenantId}/crm/tasks?assignee=me&status=all`} onClick={() => setOpen(false)} className={cn("block px-3 py-2 text-sm hover:bg-muted", !item.readAt && "bg-selected/50")}
          data-giving-reminder={item.givingReminder ? item.givingReminder.dueOn : undefined}>
          <span className="block">{t.rich(item.kind === "task_due" ? "taskDue" : item.kind === "task_overdue" ? "taskOverdue" : "assignedYou", { actor: item.actorName ?? t("aWorkspaceMember"), task: () => <span className="font-medium">{item.taskTitle}</span> })}</span>
          <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground"><time dateTime={item.createdAt}>{format.dateTime(new Date(item.createdAt), { dateStyle: "medium", timeStyle: "short", timeZone })}</time>
            {!item.readAt && <span>{t("unread")}</span>}{item.taskStatus === "done" && <span>{t("statuses.done")}</span>}</span>
        </Link></li>)}</ul></ScrollArea>}
      {data && <div className="space-y-1 border-t px-3 py-2">{(["due", "overdue"] as const).map((key) => <label key={key} className="flex min-h-11 items-center justify-between gap-2 text-sm">
        <span>{t(key === "due" ? "notifyDue" : "notifyOverdue")}</span>
        <Switch checked={data.preferences[key]} onCheckedChange={(value) => void setPreference(key, value)} />
      </label>)}</div>}
      <div className="border-t px-3 py-2"><Link href={`/workspaces/${tenantId}/crm/tasks`} onClick={() => setOpen(false)} className="text-xs text-muted-foreground hover:text-foreground hover:underline">{t("openMyTasks")}</Link></div>
    </PopoverContent>
  </Popover>;
}
