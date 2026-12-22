/** Reuse only: the shared SettingsList rows (list-block2 and list-block3, approved 2026-12-05), the shared ConfirmDialog behind Sign out everywhere and the existing screens each row opens. Settings layout restructure (founder reference docs/design/settings/settings-reference.html, 18 Dec 2026); no kit code of its own. Notes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Ban, BellRing, Bookmark, CalendarDays, Clock, DollarSign, FileText, Flag, Folder, GraduationCap, Globe, Handshake, HeartHandshake, History, Link2, MessageCircle, MessagesSquare, Network, PenLine, RotateCcw, Send, ShoppingBag, Smartphone, Building2, CircleHelp, Database, Download, Inbox, KeyRound, LogOut, Mail, Receipt, Settings2, ShieldCheck, SlidersHorizontal, Trash2, Upload, User, Users, Workflow } from "lucide-react";
import { useDownloadMyData } from "@/components/download-my-data";
import { NotificationSwitches } from "@/components/settings/settings-notifications";
import { SettingsList, type SettingsListGroup, type SettingsListRow } from "@/components/settings/settings-list";
import { useSoonRows } from "@/components/settings/soon-rows";
import { useSignOutEverywhere } from "@/components/settings/sign-out-everywhere";
import type { SettingsShell } from "@/components/settings/settings-host";
import { navEntries, visibleTo } from "@/lib/navigation";
import { can } from "@/lib/permissions";

/** Saves a file from a same-origin address by clicking a download link. */
function saveFile(href: string) { const link = document.createElement("a"); link.href = href; link.download = ""; document.body.append(link); link.click(); link.remove(); }
const rows = (id: string, list: SettingsListRow[], label?: string): SettingsListGroup => ({ id, label, rows: list });

/** Notifications: the switches of the open ministry (task reminders and one per area), then the community notices page. */
export function NotificationsPanel({ shell }: { shell: SettingsShell }) {
  const t = useTranslations("SettingsDialog.panels"), soon = useSoonRows();
  // Email frequency is chosen per community, on the person's own member page there; without a community there is nothing to choose yet.
  const { communities = [], userId } = shell.settings;
  const frequency: SettingsListRow[] = userId && communities.length
    ? communities.map((community) => ({ id: `email-frequency-${community.slug}`, kind: "link", icon: Mail, label: t("emailFrequency"), detail: community.name, href: `/communities/${encodeURIComponent(community.slug)}/members/${encodeURIComponent(userId)}` }))
    : soon(Mail, ["emailFrequency"]);
  return <div className="flex max-w-xl flex-col gap-5">
    <SettingsList groups={[rows("delivery", [...soon(Send, ["inApp", "emailNotices"]), ...frequency], t("delivery")), rows("activity", soon(MessageCircle, ["privateMessages", "communityActivity", "mentions", "eventReminders", "learningReminders", "invitationNotices"]), t("personalActivity"))]} />
    {shell.tenantId && <NotificationSwitches tenantId={shell.tenantId} role={shell.role} features={shell.features} label={shell.ministryName} note={t("ministryOnly")} plain />}
    <SettingsList groups={[
      rows("quiet", soon(Clock, ["quietHours"]), t("quietHours")),
      rows("notices", [{ id: "notices", kind: "link", icon: BellRing, label: t("communityNotices"), href: "/account/notifications" }, ...soon(BellRing, ["ministryNotices", "resetNotices"])], t("overrides")),
    ]} />
  </div>;
}

/** Privacy and permissions, as in the Settings reference: Permissions (Response preferences, where responses are on) and Your information, whose Personal data row opens its screen. */
export function PrivacyPanel({ shell, onOpen }: { shell: SettingsShell; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog.panels"), list = useTranslations("SettingsDialog.screens"), soon = useSoonRows();
  const permissions: SettingsListRow[] = [
    ...(shell.settings.rights ? [{ id: "rights", kind: "link" as const, icon: ShieldCheck, label: t("responsePreferences"), href: "/connect/rights" }] : soon(ShieldCheck, ["responsePreferences"])),
    ...soon(HeartHandshake, ["servingDirectory"]), ...soon(Ban, ["blocked"]), ...soon(Link2, ["connectedApps"]),
  ];
  return <div className="max-w-xl">
    <SettingsList groups={[
      rows("visibility", soon(Globe, ["profileVisibility", "whoMessages"]), t("visibility")),
      rows("permissions", permissions, t("permissions")),
      rows("information", [{ id: "personal-data", kind: "open", icon: Database, label: list("privacy/data"), onSelect: () => onOpen("privacy/data") }], t("information")),
    ]} />
  </div>;
}

/** Personal data (privacy/data): Download my data (JSON), Response preferences where on, and Account actions with Delete account (which refuses while they are the only owner of a ministry). */
export function PersonalDataScreen({ shell }: { shell: SettingsShell }) {
  const t = useTranslations("SettingsDialog.panels"), data = useTranslations("YourData"), soon = useSoonRows();
  const download = useDownloadMyData();
  const mine: SettingsListRow[] = [
    { id: "download", kind: "open", icon: Download, label: download.busy ? data("preparing") : data("download"), value: t("json"), disabled: !download.hydrated || download.busy, onSelect: () => void download.download() },
    ...soon(PenLine, ["requestCorrection"]),
    ...(shell.settings.rights ? [{ id: "rights", kind: "link", icon: ShieldCheck, label: t("responsePreferences"), href: "/connect/rights" } as const] : []),
  ];
  return <div className="flex max-w-xl flex-col gap-3" data-settings-screen="privacy/data">
    <SettingsList groups={[
      rows("personal", mine, t("yourInformation")),
      rows("actions", [{ id: "delete-account", kind: "link", icon: Trash2, label: t("deleteAccount"), href: "/account/delete", destructive: true, chevron: true }], t("accountActions")),
    ]} />
    {download.done && <p role="status" className="px-1 text-xs text-muted-foreground">{data("downloaded")}</p>}
    {download.error && <p role="alert" className="px-1 text-xs text-destructive">{download.error}</p>}
  </div>;
}

/** Security: this session's Sign out and Sign out everywhere (each device's own session list has no screen yet). */
export function SecurityPanel({ shell, onOpen }: { shell: SettingsShell; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), everywhere = useSignOutEverywhere(), soon = useSoonRows();
  return <div className="max-w-xl">
    <SettingsList groups={[rows("sessions", soon(Smartphone, ["sessions"]), t("panels.activeSessions")), rows("access", [
      { id: "email", kind: "open", icon: Mail, label: t("panels.signInEmail"), value: shell.email, onSelect: () => onOpen("account/email") },
      ...(shell.onSignOut ? [{ id: "sign-out", kind: "open", icon: LogOut, label: t("home.signOut"), disabled: shell.signingOut, onSelect: shell.onSignOut } as const] : []),
      everywhere.row,
    ], t("panels.accountAccess"))]} />
    {everywhere.dialog}
  </div>;
}

/** The modules that have real setup, each with its setup links (only those the viewer's role, ministry type and features reach). */
export function moduleSetups(shell: SettingsShell, t: ReturnType<typeof useTranslations>, nav: ReturnType<typeof useTranslations>) {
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
  const t = useTranslations("SettingsDialog"), nav = useTranslations("ComponentsAppShell"), soon = useSoonRows();
  if (!shell.tenantId) return null;
  const modules = moduleSetups(shell, t, nav);
  // The reference's other tools: they keep their rows until they have setup here.
  const later: SettingsListRow[] = ([[Folder, "projects"], [DollarSign, "finance"], [CalendarDays, "events"], [MessagesSquare, "communities"], [GraduationCap, "courses"], [ShoppingBag, "store"], [Send, "social"], [Network, "connect"], [MessageCircle, "chat"], [Handshake, "volunteers"], [FileText, "files"], [Globe, "website"]] as const)
    .flatMap(([icon, id]) => soon(icon, [id]));
  const open = modules.find((module) => module.id === screen);
  if (open) return <div className="max-w-xl" data-settings-screen={`modules/${open.id}`}><SettingsList groups={[rows("links", open.links)]} /></div>;
  const list: SettingsListRow[] = modules.map((module) => ({ id: module.id, kind: "open", icon: module.icon, label: module.label, value: t("panels.moduleOptions", { count: module.links.length }), chevron: true, onSelect: () => onOpen(`modules/${module.id}`) }));
  return <div className="max-w-xl" data-settings-screen="applications"><p className="st-intro">{t("panels.applicationsIntro")}</p><SettingsList groups={[rows("tools", [...list, ...later], t("panels.ministryTools"))]} /></div>;
}

/**
 * Data and security, as far as it works today: Export (people and organizations as CSV), Import (the CRM import screen) and, for the owner, Administration with
 * Transfer ownership (the Ownership screen). Activity and audit history, Recently deleted, retention and Delete ministry have no backing yet and are not shown.
 */
export function DataPanel({ shell, screen, onOpen }: { shell: SettingsShell; screen?: string | null; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog.panels"), root = useTranslations("SettingsDialog"), soon = useSoonRows();
  const tenant = shell.tenantId;
  if (!tenant) return null;
  // The reference's Danger zone, with what exists today: handing the ministry on, and taking the data out first. Deleting a ministry is not offered.
  if (screen === "danger" && shell.role === "owner") return <div className="max-w-xl" data-settings-screen="data/danger"><p className="st-intro">{t("dangerIntro")}</p><SettingsList groups={[
    rows("ownership", [{ id: "transfer-ownership", kind: "open", icon: KeyRound, label: t("transferOwnership"), onSelect: () => onOpen("members/ownership") }], t("ownershipGroup")),
    rows("before", [{ id: "export-data", kind: "open", icon: Download, label: t("exportData"), onSelect: () => onOpen("data") }], t("beforeDeleting")),
  ]} /></div>;
  return <div className="max-w-xl"><SettingsList groups={[
    // The export routes answer with a CSV file (Content-Disposition), so a download link click saves it and leaves this page where it is.
    rows("export", [
      ...soon(Download, ["exportMinistry"]),
      { id: "export-people", kind: "open", icon: User, label: t("exportPeople"), value: t("csv"), onSelect: () => saveFile(`/api/workspaces/${tenant}/crm/export?entity=person`) },
      { id: "export-organizations", kind: "open", icon: Building2, label: t("exportOrganizations"), value: t("csv"), onSelect: () => saveFile(`/api/workspaces/${tenant}/crm/export?entity=company`) },
    ], t("exportGroup")),
    ...(can(shell.role ?? "", "crm:import") ? [rows("import", [{ id: "import", kind: "link", icon: Upload, label: t("importRecords"), href: `/workspaces/${tenant}/crm/imports` }], t("importGroup"))] : []),
    rows("retention", [...soon(RotateCcw, ["recentlyDeleted"]), ...soon(Flag, ["flagInactive"])], t("retention")),
    rows("administration", [
      { id: "audit", kind: "open", icon: History, label: t("auditHistory"), value: root("comingSoon"), onSelect: () => onOpen("help/soon/audit") },
      ...(shell.role === "owner" ? [{ id: "transfer-ownership", kind: "open" as const, icon: KeyRound, label: t("transferOwnership"), onSelect: () => onOpen("members/ownership") },
        { id: "danger", kind: "open" as const, icon: Trash2, label: t("dangerZone"), destructive: true, chevron: true, onSelect: () => onOpen("data/danger") }] : []),
    ], t("administration")),
  ]} /></div>;
}

/** Purchases and receipts, Saved items and Help: rows into the personal pages that exist. */
export function PersonalLinksPanel({ kind }: { kind: "purchases" | "saved" | "help" }) {
  const t = useTranslations("SettingsDialog.panels");
  const target = { purchases: { icon: Receipt, href: "/account/purchases" }, saved: { icon: Bookmark, href: "/account/saved" }, help: { icon: CircleHelp, href: "/account/help" } }[kind];
  return <div className="max-w-xl"><SettingsList groups={[rows(kind, [{ id: kind, kind: "link", icon: target.icon, label: t(`open.${kind}`), href: target.href }])]} /></div>;
}
