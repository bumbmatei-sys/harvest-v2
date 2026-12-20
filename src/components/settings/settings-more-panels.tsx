/** Reuse only: the shared SettingsList rows (list-block2 and list-block3, approved 2026-12-05), the shared ConfirmDialog behind Sign out everywhere and the existing screens each row opens. Settings layout restructure (founder reference docs/design/settings/settings-reference.html, 18 Dec 2026); no kit code of its own. Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BellRing, Bookmark, CalendarSync, Church, CircleHelp, Database, Download, Inbox, FileDown, FileUp, LogOut, Mail, Plus, Receipt, Settings2, ShieldCheck, SlidersHorizontal, Trash2, Users, Workflow } from "lucide-react";
import { useDownloadMyData } from "@/components/download-my-data";
import { NotificationSwitches } from "@/components/settings/settings-notifications";
import { SettingsList, type SettingsListGroup, type SettingsListRow } from "@/components/settings/settings-list";
import { useSignOutEverywhere } from "@/components/settings/sign-out-everywhere";
import type { SettingsShell } from "@/components/settings/settings-host";
import { Skeleton } from "@/components/ui/skeleton";
import { ownsMinistry } from "@/lib/ministry-landing";
import { navEntries, visibleTo } from "@/lib/navigation";
import { can } from "@/lib/permissions";

type Membership = { tenantId: string; name: string; role: string; memberCount?: number; createdAt: string };
/** Saves a file from a same-origin address by clicking a download link. */
function saveFile(href: string) { const link = document.createElement("a"); link.href = href; link.download = ""; document.body.append(link); link.click(); link.remove(); }
const rows = (id: string, list: SettingsListRow[], label?: string): SettingsListGroup => ({ id, label, rows: list });

/** Notifications: the switches of the open ministry (task reminders and one per area), then the community notices page. */
export function NotificationsPanel({ shell }: { shell: SettingsShell }) {
  const t = useTranslations("SettingsDialog.panels");
  return <div className="flex max-w-xl flex-col gap-5">
    {shell.tenantId && <NotificationSwitches tenantId={shell.tenantId} role={shell.role} features={shell.features} label={shell.ministryName} note={t("ministryOnly")} plain />}
    <SettingsList groups={[rows("notices", [{ id: "notices", kind: "link", icon: BellRing, label: t("communityNotices"), href: "/account/notifications" }], t("overrides"))]} />
  </div>;
}

/** Calendar: the private calendar link page (the same page the free app uses). */
export function CalendarPanel() {
  const t = useTranslations("SettingsDialog.panels");
  return <div className="max-w-xl"><SettingsList groups={[rows("calendar", [{ id: "calendar-sync", kind: "link", icon: CalendarSync, label: t("calendarSync"), href: "/account/preferences/calendar" }])]} /></div>;
}

/** Ministries: the ministries the person belongs to, and a way to start one while they own none. */
export function MinistriesPanel() {
  const t = useTranslations("SettingsDialog.panels"), shell = useTranslations("ComponentsAppShell");
  const [list, setList] = useState<Membership[] | "error" | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/workspaces", { cache: "no-store" }).then((response) => (response.ok ? response.json() : "error")).then((body: unknown) => { if (live) setList(Array.isArray(body) ? (body as Membership[]) : "error"); }).catch(() => { if (live) setList("error"); });
    return () => { live = false; };
  }, []);
  if (list === null) return <div className="max-w-xl space-y-2" aria-busy="true"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>;
  if (list === "error") return <p role="alert" className="max-w-xl text-sm text-destructive">{t("ministriesFailed")}</p>;
  const groups: SettingsListGroup[] = [];
  if (list.length > 0) groups.push(rows("ministries", list.map((ministry) => ({ id: `ministry-${ministry.tenantId}`, kind: "link" as const, icon: Church, label: ministry.name, value: shell(`roles.${ministry.role as "owner"}`), href: `/workspaces/${ministry.tenantId}/home` }))));
  if (!ownsMinistry(list)) groups.push(rows("start", [{ id: "start-ministry", kind: "link", icon: Plus, label: t("startMinistry"), href: "/workspaces/new" }]));
  return <div className="max-w-xl">{list.length === 0 && <p className="mb-3 text-sm text-muted-foreground">{t("noMinistries")}</p>}<SettingsList groups={groups} /></div>;
}

/** Privacy and permissions, as in the Settings reference: Permissions (Response preferences, where responses are on) and Your information, whose Personal data row opens its screen. */
export function PrivacyPanel({ shell, onOpen }: { shell: SettingsShell; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog.panels"), list = useTranslations("SettingsDialog.screens");
  const permissions: SettingsListRow[] = shell.settings.rights ? [{ id: "rights", kind: "link", icon: ShieldCheck, label: t("responsePreferences"), href: "/connect/rights" }] : [];
  return <div className="max-w-xl">
    <SettingsList groups={[
      ...(permissions.length ? [rows("permissions", permissions, t("permissions"))] : []),
      rows("information", [{ id: "personal-data", kind: "open", icon: Database, label: list("privacy/data"), onSelect: () => onOpen("privacy/data") }], t("information")),
    ]} />
  </div>;
}

/** Personal data (privacy/data): Download my data (JSON), Response preferences where on, and Account actions with Delete account (which refuses while they are the only owner of a ministry). */
export function PersonalDataScreen({ shell }: { shell: SettingsShell }) {
  const t = useTranslations("SettingsDialog.panels"), data = useTranslations("YourData");
  const download = useDownloadMyData();
  const mine: SettingsListRow[] = [
    { id: "download", kind: "open", icon: Download, label: download.busy ? data("preparing") : data("download"), value: t("json"), disabled: !download.hydrated || download.busy, onSelect: () => void download.download() },
    ...(shell.settings.rights ? [{ id: "rights", kind: "link", icon: ShieldCheck, label: t("responsePreferences"), href: "/connect/rights" } as const] : []),
  ];
  return <div className="flex max-w-xl flex-col gap-3" data-settings-screen="privacy/data">
    <SettingsList groups={[
      rows("personal", mine, t("yourInformation")),
      rows("actions", [{ id: "delete-account", kind: "link", icon: Trash2, label: t("deleteAccount"), href: "/account/delete", destructive: true }], t("accountActions")),
    ]} />
    {download.done && <p role="status" className="px-1 text-xs text-muted-foreground">{data("downloaded")}</p>}
    {download.error && <p role="alert" className="px-1 text-xs text-destructive">{download.error}</p>}
  </div>;
}

/** Security: this session's Sign out and Sign out everywhere (each device's own session list has no screen yet). */
export function SecurityPanel({ shell, onOpen }: { shell: SettingsShell; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), everywhere = useSignOutEverywhere();
  return <div className="max-w-xl">
    <SettingsList groups={[rows("access", [
      { id: "email", kind: "open", icon: Mail, label: t("panels.signInEmail"), value: shell.email, onSelect: () => onOpen("account/email") },
      ...(shell.onSignOut ? [{ id: "sign-out", kind: "open", icon: LogOut, label: t("home.signOut"), disabled: shell.signingOut, onSelect: shell.onSignOut } as const] : []),
      everywhere.row,
    ], t("panels.accountAccess"))]} />
    {everywhere.dialog}
  </div>;
}

/** The modules that have real setup, each with its setup links (only those the viewer's role, ministry type and features reach). */
function moduleSetups(shell: SettingsShell, t: ReturnType<typeof useTranslations>, nav: ReturnType<typeof useTranslations>) {
  const tenant = shell.tenantId;
  const pick = (id: string, icon: typeof Users): SettingsListRow[] => {
    const entry = navEntries.find((item) => item.id === id);
    return entry && visibleTo(entry, shell.role, shell.audience, shell.features) ? [{ id, kind: "link", icon, label: nav(entry.label), href: `/workspaces/${tenant}${entry.path}` }] : [];
  };
  const inbox: SettingsListRow[] = can(shell.role ?? "", "social:inbox") && shell.features.includes("social") ? [{ id: "inbox-settings", kind: "link", icon: Settings2, label: t("inboxSettings"), href: `/workspaces/${tenant}/social/inbox?view=settings` }] : [];
  return [
    { id: "crm", icon: Users, label: t("panels.moduleCrm"), links: [...pick("crmFields", SlidersHorizontal), ...pick("pipelineSettings", Workflow)] },
    { id: "social", icon: Inbox, label: t("panels.moduleSocial"), links: inbox },
    { id: "newsletter", icon: Mail, label: t("panels.moduleNewsletter"), links: pick("newsletterSender", Mail) },
    { id: "giving", icon: Receipt, label: t("panels.moduleGiving"), links: pick("receiptSettings", Receipt) },
  ].filter((module) => module.links.length > 0);
}

/** Applications (module setup): one Ministry tools group, a row per module with setup ("N options"), each opening that module's existing setup links. */
export function ModulesPanel({ shell, screen, onOpen }: { shell: SettingsShell; screen: string | null; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), nav = useTranslations("ComponentsAppShell");
  if (!shell.tenantId) return null;
  const modules = moduleSetups(shell, t, nav);
  const open = modules.find((module) => module.id === screen);
  if (open) return <div className="max-w-xl" data-settings-screen={`modules/${open.id}`}><SettingsList groups={[rows("links", open.links)]} /></div>;
  const list: SettingsListRow[] = modules.map((module) => ({ id: module.id, kind: "open", icon: module.icon, label: module.label, value: t("panels.moduleOptions", { count: module.links.length }), chevron: true, onSelect: () => onOpen(`modules/${module.id}`) }));
  return <div className="max-w-xl" data-settings-screen="applications"><p className="st-intro">{t("panels.applicationsIntro")}</p><SettingsList groups={[rows("tools", list, t("panels.ministryTools"))]} /></div>;
}

/** Data and migration: the CRM export and the CRM import screen. (Other exports, Recently deleted and the retention setting have no backing yet.) */
export function DataPanel({ shell }: { shell: SettingsShell }) {
  const t = useTranslations("SettingsDialog.panels");
  const tenant = shell.tenantId;
  if (!tenant) return null;
  return <div className="max-w-xl"><SettingsList groups={[rows("crm-data", [
    // The export routes answer with a CSV file (Content-Disposition), so a download link click saves it and leaves this page where it is.
    { id: "export-people", kind: "open", icon: FileDown, label: t("exportPeople"), onSelect: () => saveFile(`/api/workspaces/${tenant}/crm/export?entity=person`) },
    { id: "export-organizations", kind: "open", icon: FileDown, label: t("exportOrganizations"), onSelect: () => saveFile(`/api/workspaces/${tenant}/crm/export?entity=company`) },
    ...(can(shell.role ?? "", "crm:import") ? [{ id: "import", kind: "link" as const, icon: FileUp, label: t("importRecords"), href: `/workspaces/${tenant}/crm/imports` }] : []),
  ], t("moduleCrm"))]} /></div>;
}

/** Purchases and receipts, Saved items and Help: rows into the personal pages that exist. */
export function PersonalLinksPanel({ kind }: { kind: "purchases" | "saved" | "help" }) {
  const t = useTranslations("SettingsDialog.panels");
  const target = { purchases: { icon: Receipt, href: "/account/purchases" }, saved: { icon: Bookmark, href: "/account/saved" }, help: { icon: CircleHelp, href: "/account/help" } }[kind];
  return <div className="max-w-xl"><SettingsList groups={[rows(kind, [{ id: kind, kind: "link", icon: target.icon, label: t(`open.${kind}`), href: target.href }])]} /></div>;
}
