/** Reuse only: the shared SettingsList switch rows (list-block3, approved 2026-11-27) moved out of settings-home.tsx so the Notifications section and the home share them. No kit code of its own. Notes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { BellRing, Briefcase, CalendarClock, HandHeart, ListChecks, MessagesSquare, Send, Settings } from "lucide-react";
import { SettingsList, type SettingsListRow } from "@/components/settings/settings-list";
import { useTaskNotifications, type TaskReminderKey } from "@/hooks/use-task-notifications";
import { useNotificationAreas, type NotificationArea } from "@/hooks/use-notification-areas";
import { notificationAreasFor, showsTaskReminders } from "@/lib/settings-sections";
import type { NavFeature } from "@/lib/navigation";

const areaIcons: Record<NotificationArea, typeof BellRing> = { communities: MessagesSquare, office: Briefcase, social: Send, taskAssignments: ListChecks, volunteers: HandHeart, ministryAdministration: Settings };

/**
 * The Notifications group (Harvest Mobile M21; Eden 38: one card of switch rows): `lead` rows first (the task reminders), then one switch per area
 * (Communities, Office, Social, Task assignments, Volunteers, Ministry admin) on the area preferences route. Turning an area off also stops that
 * area's email.
 */
export function NotificationList({ tenantId, areas, lead = [], leadError = "" }: { tenantId: string; areas: readonly NotificationArea[]; lead?: SettingsListRow[]; leadError?: string }) {
  const t = useTranslations("SettingsDialog.home");
  const { data, error, setArea } = useNotificationAreas(tenantId);
  const rows: SettingsListRow[] = [...lead, ...areas.map((area): SettingsListRow => ({
    id: `area-${area}`, kind: "switch", icon: areaIcons[area], label: t(`areas.${area}`), checked: data?.[area] ?? true, disabled: data === null,
    onCheckedChange: (value: boolean) => void setArea(area, value),
  }))];
  const problem = leadError || (areas.length > 0 ? error : "");
  if (rows.length === 0) return null;
  return <div className="flex flex-col gap-2" data-settings-notifications="">
    <SettingsList groups={[{ id: "notifications", label: t("groups.notifications"), rows }]} />
    {problem && <p role="alert" className="px-1 text-xs text-destructive">{problem}</p>}
  </div>;
}

/** My due and overdue task reminders in the open ministry, on the same route and logic as the CRM bell, leading the Notifications group. */
export function WithTaskReminders({ tenantId, areas }: { tenantId: string; areas: readonly NotificationArea[] }) {
  const t = useTranslations("SettingsDialog.home");
  const { data, error, setPreference } = useTaskNotifications(tenantId);
  const icons = { due: CalendarClock, overdue: BellRing } as const;
  const rows: SettingsListRow[] = (["due", "overdue"] as const satisfies readonly TaskReminderKey[]).map((key) => ({
    id: `reminder-${key}`, kind: "switch", icon: icons[key], label: t(`reminders.${key}`), checked: data?.preferences[key] ?? true, disabled: data === null,
    onCheckedChange: (value: boolean) => void setPreference(key, value),
  }));
  return <NotificationList tenantId={tenantId} areas={areas} lead={rows} leadError={error} />;
}


/** The notification switches the viewer's role and features allow: task reminders first where tasks are readable, then one switch per area. */
export function NotificationSwitches({ tenantId, role, features }: { tenantId: string; role?: string; features: readonly NavFeature[] }) {
  const areas = notificationAreasFor({ role, features });
  return showsTaskReminders({ hasMinistry: true, role }) ? <WithTaskReminders tenantId={tenantId} areas={areas} /> : <NotificationList tenantId={tenantId} areas={areas} />;
}
