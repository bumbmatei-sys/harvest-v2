/** Harvest-owned composition of the shared SettingsList switch rows and phone drawer: a switch per kind of notice, grouped by area. No new kit code. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AtSign, Building2, CalendarDays, Gift, HandHeart, ListChecks, MessagesSquare, Send, Waypoints, type LucideIcon } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import type { PhoneTone } from "@/lib/phone-apps";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { SettingsList, type SettingsListRow } from "@/components/settings/settings-list";
import { useRequest } from "@/hooks/use-request";
import { useTaskNotifications, type TaskReminderKey } from "@/hooks/use-task-notifications";
import { notificationAreasChanged } from "@/hooks/use-notification-areas";
import type { NoticeKindGroup } from "@/lib/notice-kinds";

const icons: Record<NoticeKindGroup["id"], LucideIcon> = { tasks: ListChecks, volunteers: HandHeart, documents: AtSign, social: Send, referrals: Waypoints, giving: Gift, events: CalendarDays, communities: MessagesSquare, ownership: Building2 };
/** Each area keeps one colour, on the app tile used everywhere. */
const tones: Record<NoticeKindGroup["id"], PhoneTone> = { tasks: "blue", volunteers: "rose", documents: "indigo", social: "violet", referrals: "teal", giving: "green", events: "orange", communities: "sky", ownership: "slate" };
const tile = (group: NoticeKindGroup["id"]) => <AppTile app={{ icon: icons[group], tone: tones[group] }} className="size-8" />;
type Answer = { groups: NoticeKindGroup[]; muted: string[]; off: string[] };

function useReminderRows(tenantId: string, /** Called once a change is saved: it hides or shows rows already listed. */ onSaved?: () => void) {
  const t = useTranslations("Notifications.kindSettings"), { data, error, setPreference } = useTaskNotifications(tenantId);
  const rows: SettingsListRow[] = (["due", "overdue"] as const satisfies readonly TaskReminderKey[]).map((key) => ({ id: `reminder-${key}`, kind: "switch", icon: ListChecks, leading: tile("tasks"),
    label: t(`kinds.task_${key}`), checked: data?.preferences[key] ?? true, disabled: data === null, onCheckedChange: (value: boolean) => void setPreference(key, value).then(onSaved) }));
  return { rows, error };
}

function Groups({ tenantId, reminders }: { tenantId: string | null; /** Due and overdue rows that lead the Tasks group. */ reminders: SettingsListRow[] }) {
  const t = useTranslations("Notifications.kindSettings"), request = useRequest();
  const [data, setData] = useState<Answer | null>(null), [error, setError] = useState("");
  const endpoint = tenantId ? `/api/workspaces/${tenantId}/notifications/kinds` : "/api/account/notifications/kinds";
  useEffect(() => {
    let cancelled = false;
    const load = () => void request<Answer>(endpoint, { method: "GET" }).then((result) => { if (cancelled) return; if (result.ok) setData(result.data); else setError(result.error); });
    load();
    window.addEventListener(notificationAreasChanged, load);
    return () => { cancelled = true; window.removeEventListener(notificationAreasChanged, load); };
  }, [request, endpoint]);
  async function set(kind: string, on: boolean) {
    const flip = (value: boolean) => setData((current) => current && { ...current, muted: value ? current.muted.filter((item) => item !== kind) : [...current.muted, kind] });
    flip(on); setError("");
    const result = await request(endpoint, { method: "PUT", body: { kind, on } });
    if (!result.ok) { flip(!on); setError(result.error); }
  }
  const groups = (data?.groups ?? []).map((group) => ({ id: group.id, label: t(`groups.${group.id}`), rows: [...(group.id === "tasks" ? reminders : []), ...group.rows.map((row): SettingsListRow => {
    const base = { id: `kind-${row.kind}`, icon: icons[group.id], leading: tile(group.id), label: t(`kinds.${row.kind}` as "kinds.shifts") };
    // What cannot be turned off says so and shows no switch.
    if (row.locked) return { ...base, kind: "value", value: t("alwaysOn") };
    return { ...base, kind: "switch", detail: data!.off.includes(row.kind) ? t("areaOff") : undefined, checked: !data!.off.includes(row.kind) && !data!.muted.includes(row.kind),
      disabled: data!.off.includes(row.kind), onCheckedChange: (value: boolean) => void set(row.kind, value) };
  })] }));
  return <div className="flex flex-col gap-3" data-notice-kinds="">
    {groups.length > 0 && <SettingsList groups={groups} />}
    {error && <p role="alert" className="px-1 text-xs text-destructive">{error}</p>}
  </div>;
}

function MinistrySheetGroups({ tenantId, onSaved }: { tenantId: string; onSaved?: () => void }) {
  const reminders = useReminderRows(tenantId, onSaved);
  return <><Groups tenantId={tenantId} reminders={reminders.rows} />{reminders.error && <p role="alert" className="px-1 text-xs text-destructive">{reminders.error}</p>}</>;
}

/** The kinds as groups in a settings screen, which has its own due and overdue rows. */
export function NoticeKindSwitches({ tenantId }: { tenantId: string | null }) {
  return <Groups tenantId={tenantId} reminders={[]} />;
}

/** "Notification settings", opened from the sheet's ••• button: every switch per kind, due and overdue included. */
export function NoticeKindSheet({ tenantId, open, onOpenChange, onSaved }: { tenantId: string | null; open: boolean; onOpenChange: (open: boolean) => void; /** A due or overdue switch was saved. */ onSaved?: () => void }) {
  const t = useTranslations("Notifications");
  return <PhoneSheet open={open} onOpenChange={onOpenChange}>
    <PhoneSheetContent title={t("settings")} closeLabel={t("close")} className="overflow-y-auto" data-notice-kind-sheet="">
      {tenantId ? <MinistrySheetGroups tenantId={tenantId} onSaved={onSaved} /> : <Groups tenantId={null} reminders={[]} />}
    </PhoneSheetContent>
  </PhoneSheet>;
}
