/** Derived from Shadcn UI Kit item profile-block11 (premium), registry retrieved 2026-11-28, approved 2026-11-27 and again on the 5 Dec 2026 phone Settings list: the round avatar (the Avatar fallback, filled with the primary tint and enlarged) with the name and email under it, centred here, without the kit's camera button (there is no photo upload yet). The rows are list-block2 through the shared SettingsList. Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { BellRing, Briefcase, CalendarClock, HandHeart, ListChecks, LogOut, Mail, MessagesSquare, Send, Settings, Trash2 } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { memberInitials } from "@/lib/community-members";
import { useThemeControls } from "@/components/theme-controls";
import { SettingsList, type SettingsListGroup, type SettingsListRow } from "@/components/settings/settings-list";
import type { SettingsShell } from "@/components/settings/settings-host";
import { useTaskNotifications, type TaskReminderKey } from "@/hooks/use-task-notifications";
import { useNotificationAreas, type NotificationArea } from "@/hooks/use-notification-areas";
import { useSignOutEverywhere } from "@/components/settings/sign-out-everywhere";
import { notificationAreasFor, settingsGroups, showsTaskReminders, type SettingsSection, type SettingsSectionId } from "@/lib/settings-sections";

const modeLabels = { light: "day", dark: "night", system: "system" } as const;

const areaIcons: Record<NotificationArea, typeof BellRing> = { communities: MessagesSquare, office: Briefcase, social: Send, taskAssignments: ListChecks, volunteers: HandHeart, ministryAdministration: Settings };

/**
 * The Notifications group (Harvest Mobile M21; Eden 38: one card of switch rows): `lead` rows first (the task reminders), then one switch per area
 * (Communities, Office, Social, Task assignments, Volunteers, Ministry admin) on the area preferences route. Turning an area off also stops that
 * area's email.
 */
function NotificationList({ tenantId, areas, lead = [], leadError = "" }: { tenantId: string; areas: readonly NotificationArea[]; lead?: SettingsListRow[]; leadError?: string }) {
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
function WithTaskReminders({ tenantId, areas }: { tenantId: string; areas: readonly NotificationArea[] }) {
  const t = useTranslations("SettingsDialog.home");
  const { data, error, setPreference } = useTaskNotifications(tenantId);
  const icons = { due: CalendarClock, overdue: BellRing } as const;
  const rows: SettingsListRow[] = (["due", "overdue"] as const satisfies readonly TaskReminderKey[]).map((key) => ({
    id: `reminder-${key}`, kind: "switch", icon: icons[key], label: t(`reminders.${key}`), checked: data?.preferences[key] ?? true, disabled: data === null,
    onCheckedChange: (value: boolean) => void setPreference(key, value),
  }));
  return <NotificationList tenantId={tenantId} areas={areas} lead={rows} leadError={error} />;
}

/**
 * The Settings pop-up on a phone: the person (avatar, name, email), then You and Ministry with a row per section the viewer can open (the same
 * sections as the desktop side list), the notification switches (task reminders and one per area) where a ministry is open, and Account: the email, Sign out, Sign out everywhere and Delete account.
 */
export function SettingsHome({ sections, shell, onSection }: { sections: readonly SettingsSection[]; shell: SettingsShell; onSection: (section: SettingsSectionId) => void }) {
  const t = useTranslations("SettingsDialog"), modes = useTranslations("ComponentsAppearancePicker");
  const { hydrated, modePreference } = useThemeControls();
  const name = shell.name ?? shell.email;
  const value = (id: SettingsSectionId) => id === "appearance" ? (hydrated ? modes(modeLabels[modePreference]) : undefined) : id === "ministry" ? shell.ministryName : undefined;
  const groups: SettingsListGroup[] = settingsGroups.map((group) => ({
    id: group, label: t(`groups.${group}`),
    rows: sections.filter((item) => item.group === group).map((item) => ({ id: item.id, kind: "open", icon: item.icon, label: t(`sectionNames.${item.id}`), value: value(item.id), onSelect: () => onSection(item.id) })),
  }));
  const everywhere = useSignOutEverywhere();
  const account: SettingsListRow[] = [
    { id: "email", kind: "value", icon: Mail, label: t("home.email"), value: shell.email },
    ...(shell.onSignOut ? [{ id: "sign-out", kind: "open", icon: LogOut, label: t("home.signOut"), destructive: true, disabled: shell.signingOut, onSelect: shell.onSignOut } as const] : []),
    everywhere.row,
    { id: "delete-account", kind: "link", icon: Trash2, label: t("home.deleteAccount"), destructive: true, href: "/account/delete" },
  ];
  return <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 pb-6" data-settings-home="">
    <div className="flex flex-col items-center gap-1 pt-2 text-center">
      <Avatar className="mb-2 size-24"><AvatarFallback aria-hidden="true" className="bg-primary/15 text-2xl font-medium text-primary">{memberInitials(name)}</AvatarFallback></Avatar>
      <p className="max-w-full truncate text-base font-semibold">{name}</p>
      <p className="max-w-full truncate text-sm text-muted-foreground">{shell.email}</p>
    </div>
    <SettingsList groups={groups} />
    {shell.tenantId && (showsTaskReminders({ hasMinistry: true, role: shell.role })
      ? <WithTaskReminders tenantId={shell.tenantId} areas={notificationAreasFor({ role: shell.role, features: shell.features })} />
      : <NotificationList tenantId={shell.tenantId} areas={notificationAreasFor({ role: shell.role, features: shell.features })} />)}
    <SettingsList groups={[{ id: "account", label: t("home.groups.account"), rows: account }]} />
    {everywhere.dialog}
  </div>;
}
