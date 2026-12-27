/** Reuse only: the shared SettingsList rows (list-block2 and list-block3, approved 2026-12-05), the shared ConfirmDialog behind Sign out everywhere and the existing screens each row opens. Settings layout restructure (founder reference docs/design/settings/settings-reference.html, 18 Dec 2026); no kit code of its own. Notes: docs/ui-sources.md. */
"use client";
import { requestError } from "@/i18n/errors";
import { notify } from "@/lib/toast";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMediaQuery } from "@/hooks/use-media-query";
import { connectedAccountsHref, phoneSettingsQuery } from "@/lib/settings-sections";
import { ArrowLeftRight, Ban, BellRing, Bookmark, CalendarCheck, TextCursorInput, Clock, Flag, Globe, HeartHandshake, History, Link2, MessageCircle, PenLine, RotateCcw, Send, Smartphone, Building2, CircleHelp, Database, Download, KeyRound, LogOut, Mail, Receipt, ShieldCheck, Trash2, Upload, User, UsersRound, UserRound } from "lucide-react";
import { useDownloadMyData } from "@/components/download-my-data";
import { NotificationSwitches } from "@/components/settings/settings-notifications";
import { SettingsList, type SettingsListGroup, type SettingsListRow } from "@/components/settings/settings-list";
import { settingsModules, type ModuleRow } from "@/components/settings/settings-modules";
import { CorrectionSheet } from "@/components/settings/correction-sheet";
import { useSoonRows } from "@/components/settings/soon-rows";
import { useSignOutEverywhere } from "@/components/settings/sign-out-everywhere";
import { usePutBackRow } from "@/components/ministry-closing/put-back-row";
import { CloseMinistryScreen } from "@/components/ministry-closing/close-ministry-screen";
import { AppTile } from "@/components/phone-nav/app-dock";
import type { SettingsShell } from "@/components/settings/settings-host";
import { navEntries, visibleTo } from "@/lib/navigation";
import { can } from "@/lib/permissions";

/** Saves a file from a same-origin address by clicking a download link. */
function saveFile(href: string) { const link = document.createElement("a"); link.href = href; link.download = ""; document.body.append(link); link.click(); link.remove(); }
/** The same, read first, so that a refusal (a file too large to write in one piece) is said instead of saved as a file. */
async function fetchFile(href: string) {
  const response = await fetch(href).catch(() => null);
  if (!response?.ok) { const body = await response?.json().catch(() => null) as { error?: string } | null; notify.error(requestError(body?.error, "Errors.somethingWentWrongPleaseTryAgain")); return; }
  const url = URL.createObjectURL(await response.blob()), link = document.createElement("a");
  link.href = url;
  link.download = /filename="?([^";]+)/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "export.csv";
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const rows = (id: string, list: SettingsListRow[], label?: string): SettingsListGroup => ({ id, label, rows: list });

/**
 * A choice made per community, on the person's own member page there (email frequency, who can message them). One community: the row opens that page;
 * several: it asks which one; none: there is nothing to choose yet, so it says "Coming soon".
 */
function useMemberPageRow(shell: SettingsShell, soonId: string, id: string, icon: typeof Mail, label: string, offers: (community: { memberMessages?: boolean }) => boolean = () => true) {
  const soon = useSoonRows(), app = useTranslations("ComponentsAppShell"), phone = useMediaQuery(phoneSettingsQuery);
  const { communities: joined = [], userId } = shell.settings, communities = joined.filter(offers), [choosing, setChoosing] = useState(false);
  const choices: SettingsListRow[] = userId ? communities.map((community) => ({ id: `${id}-${community.slug}`, kind: "link", icon: UsersRound, label: community.name, href: `/communities/${encodeURIComponent(community.slug)}/members/${encodeURIComponent(userId)}?tab=settings` })) : [];
  const list_: SettingsListRow[] = choices.length === 0 ? soon(icon, [soonId])
    : choices.length === 1 ? [{ ...choices[0], id, icon, label, detail: communities[0].name }]
      : [{ id, kind: "open", icon, label, onSelect: () => setChoosing(true) }];
  const list = <SettingsList groups={[rows("communities", choices)]} />, attributes = { [`data-${id}`]: "" };
  const chooser = choices.length > 1 && (phone
    ? <PhoneSheet open={choosing} onOpenChange={setChoosing}><PhoneSheetContent fit title={label} closeLabel={app("phoneBack")} className="overflow-y-auto" {...attributes}>{list}</PhoneSheetContent></PhoneSheet>
    : <Dialog open={choosing} onOpenChange={setChoosing}><DialogContent className="max-h-[80dvh] overflow-y-auto sm:max-w-md" aria-describedby={undefined} {...attributes}><DialogHeader><DialogTitle>{label}</DialogTitle></DialogHeader>{list}</DialogContent></Dialog>);
  return { rows: list_, chooser };
}

/** Notifications: the switches of the open ministry (task reminders and one per area), then the community notices page. */
export function NotificationsPanel({ shell }: { shell: SettingsShell }) {
  const t = useTranslations("SettingsDialog.panels"), soon = useSoonRows();
  const frequency = useMemberPageRow(shell, "emailFrequency", "email-frequency", Mail, t("emailFrequency"));
  return <div className="flex max-w-xl flex-col gap-5">
    <SettingsList groups={[rows("delivery", [...soon(Send, ["inApp", "emailNotices"]), ...frequency.rows], t("delivery")), rows("activity", soon(MessageCircle, ["privateMessages", "communityActivity", "mentions", "eventReminders", "learningReminders", "invitationNotices"]), t("personalActivity"))]} />
    {frequency.chooser}
    {shell.tenantId && <NotificationSwitches tenantId={shell.tenantId} role={shell.role} features={shell.features} label={shell.ministryName} note={t("ministryOnly")} plain extra={soon(BellRing, ["newContacts", "followUpReminders", "donations", "projectUpdates"])} />}
    <SettingsList groups={[
      rows("quiet", soon(Clock, ["quietHours"]), t("quietHours")),
      rows("notices", [{ id: "notices", kind: "link", icon: BellRing, label: t("communityNotices"), href: "/account/notifications" }, ...soon(BellRing, ["ministryNotices", "resetNotices"])], t("overrides")),
    ]} />
  </div>;
}

/** Privacy and permissions, as in the Settings reference: Permissions (Response preferences, where responses are on) and Your information, whose Personal data row opens its screen. */
export function PrivacyPanel({ shell, onOpen }: { shell: SettingsShell; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog.panels"), list = useTranslations("SettingsDialog.screens"), soon = useSoonRows();
  const soonLabel = useTranslations("SettingsDialog.soonRows");
  const whoMessages = useMemberPageRow(shell, "whoMessages", "who-messages", MessageCircle, soonLabel("whoMessages"), (community) => community.memberMessages === true);
  // Each row opens the screen behind it; one with nothing behind it for this person keeps its place and says "Coming soon".
  const apps = connectedAccountsHref(shell.tenantId, shell.role, shell.features);
  const permissions: SettingsListRow[] = [
    ...(shell.settings.rights ? [{ id: "rights", kind: "link" as const, icon: ShieldCheck, label: t("responsePreferences"), href: "/connect/rights" }] : soon(ShieldCheck, ["responsePreferences"])),
    ...(shell.settings.ministers ? [{ id: "serving-directory", kind: "link" as const, icon: HeartHandshake, label: soonLabel("servingDirectory"), href: "/account/minister" }] : soon(HeartHandshake, ["servingDirectory"])),
    { id: "blocked", kind: "open", icon: Ban, label: list("privacy/blocked"), onSelect: () => onOpen("privacy/blocked") },
    ...(apps ? [{ id: "connected-apps", kind: "link" as const, icon: Link2, label: soonLabel("connectedApps"), href: apps }] : soon(Link2, ["connectedApps"])),
  ];
  // Visibility is set per community, on the Community profiles screen.
  const visibility: SettingsListRow[] = shell.settings.communities?.length
    ? [{ id: "profile-visibility", kind: "open", icon: Globe, label: soonLabel("profileVisibility"), onSelect: () => onOpen("profile/communities") }]
    : soon(Globe, ["profileVisibility"]);
  return <div className="max-w-xl">
    {whoMessages.chooser}
    <SettingsList groups={[
      rows("visibility", [...visibility, ...whoMessages.rows], t("visibility")),
      rows("permissions", permissions, t("permissions")),
      rows("information", [{ id: "personal-data", kind: "open", icon: Database, label: list("privacy/data"), onSelect: () => onOpen("privacy/data") }], t("information")),
    ]} />
  </div>;
}

/** Personal data (privacy/data): Download my data (JSON), a correction asked of a ministry, Response preferences where on, and Account actions with Delete account (which refuses while they are the only owner of a ministry). */
export function PersonalDataScreen({ shell, onOpen }: { shell: SettingsShell; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog.panels"), data = useTranslations("YourData"), correction = useTranslations("SettingsDialog.correction");
  const [asking, setAsking] = useState(false), [sent, setSent] = useState(false);
  const download = useDownloadMyData();
  const mine: SettingsListRow[] = [
    { id: "download", kind: "open", icon: Download, label: download.busy ? data("preparing") : data("download"), value: t("json"), disabled: !download.hydrated || download.busy, onSelect: () => void download.download() },
    { id: "correction", kind: "open", icon: PenLine, label: correction("title"), onSelect: () => { setSent(false); setAsking(true); } },
    // The person's own Harvest account is theirs to change, not a ministry's.
    { id: "account-details", kind: "open", icon: UserRound, label: correction("ownDetails"), onSelect: () => onOpen("profile") },
    ...(shell.settings.rights ? [{ id: "rights", kind: "link", icon: ShieldCheck, label: t("responsePreferences"), href: "/connect/rights" } as const] : []),
  ];
  return <div className="flex max-w-xl flex-col gap-3" data-settings-screen="privacy/data">
    <SettingsList groups={[
      rows("personal", mine, t("yourInformation")),
      rows("actions", [{ id: "delete-account", kind: "link", icon: Trash2, label: t("deleteAccount"), href: "/account/delete", destructive: true, chevron: true }], t("accountActions")),
    ]} />
    {asking && <CorrectionSheet onClose={() => setAsking(false)} onSent={() => { setAsking(false); setSent(true); }} />}
    {sent && <p role="status" className="px-1 text-xs text-muted-foreground">{correction("sent")}</p>}
    {download.done && <p role="status" className="px-1 text-xs text-muted-foreground">{data("downloaded")}</p>}
    {download.error && <p role="alert" className="px-1 text-xs text-destructive">{download.error}</p>}
  </div>;
}

/** Security: the signed-in devices screen, this session's Sign out and Sign out everywhere. */
export function SecurityPanel({ shell, onOpen }: { shell: SettingsShell; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), everywhere = useSignOutEverywhere();
  return <div className="max-w-xl">
    <SettingsList groups={[rows("sessions", [{ id: "devices", kind: "open", icon: Smartphone, label: t("screens.security/devices"), onSelect: () => onOpen("security/devices") }], t("panels.activeSessions")), rows("access", [
      { id: "email", kind: "open", icon: Mail, label: t("panels.signInEmail"), value: shell.email, onSelect: () => onOpen("account/email") },
      ...(shell.onSignOut ? [{ id: "sign-out", kind: "open", icon: LogOut, label: t("home.signOut"), disabled: shell.signingOut, onSelect: shell.onSignOut } as const] : []),
      everywhere.row,
    ], t("panels.accountAccess"))]} />
    {everywhere.dialog}
  </div>;
}

/** Module setup (Applications): one Ministry tools group with every module of the reference ("N options"), each opening its rows. */
export function ModulesPanel({ shell, screen, onOpen }: { shell: SettingsShell; screen: string | null; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), tenant = shell.tenantId;
  if (!tenant) return null;
  /** Where a module's row leads for this viewer, or null while there is nothing there yet. */
  const leads = ([, target]: ModuleRow): { kind: "open"; onSelect: () => void } | { kind: "link"; href: string } | null => {
    if (target?.startsWith("open:")) return { kind: "open", onSelect: () => onOpen(target.slice(5)) };
    const entry = target?.startsWith("nav:") ? navEntries.find((item) => item.id === target.slice(4)) : undefined;
    if (entry && visibleTo(entry, shell.role, shell.audience, shell.features)) return { kind: "link", href: `/workspaces/${tenant}${entry.path}` };
    // Organizations or Pipelines switched off: the switch that brings them back.
    const off = target === "nav:companies" ? "organizationsOff" : target === "nav:pipelineSettings" ? "pipelinesOff" : null;
    if (off && shell.features.includes(off) && (shell.role === "owner" || shell.role === "admin")) return { kind: "open", onSelect: () => onOpen("ministry/general") };
    if (target === "inbox" && can(shell.role ?? "", "social:inbox") && shell.features.includes("social")) return { kind: "link", href: `/workspaces/${tenant}/social/inbox?view=settings` };
    if (target === "schedules" && can(shell.role ?? "", "social:schedule") && shell.features.includes("social")) return { kind: "link", href: `/workspaces/${tenant}/social/planner?schedules=1` };
    return null;
  };
  const open = settingsModules.find((module) => module.id === screen);
  if (open) {
    const row = (entry: ModuleRow): SettingsListRow => {
      const [id] = entry, base = { id, icon: open.icon, label: t(`moduleRows.${id}`) }, to = leads(entry);
      return to ? { ...base, ...to } : { id: `soon-${id}`, kind: "value", icon: open.icon, label: base.label, value: t("comingSoon") };
    };
    return <div className="max-w-xl" data-settings-screen={`modules/${open.id}`}>
      <SettingsList groups={[rows("links", open.rows.map(row), t("panels.modulePreferences", { module: t(`screens.modules/${open.id as "crm"}`) })), ...(open.more ? [rows(open.more[0], open.more[1].map(row), t(`panels.moduleGroups.${open.more[0] as "more"}`))] : [])]} /></div>;
  }
  const list: SettingsListRow[] = settingsModules.map((module) => ({ id: module.id, kind: "open", icon: module.icon, label: t(`screens.modules/${module.id as "crm"}`), value: t("panels.moduleOptions", { count: module.rows.length }), chevron: true, onSelect: () => onOpen(`modules/${module.id}`) }));
  return <div className="max-w-xl" data-settings-screen="applications"><SettingsList groups={[rows("tools", list, t("panels.ministryTools"))]} /></div>;
}

/**
 * Data and security, as far as it works today: Export (people and organizations as CSV), Import (the CRM import screen) and, for the owner, Administration with
 * Transfer ownership (the Ownership screen). Activity and audit history, Recently deleted, retention have no backing yet and are not shown.
 */
export function DataPanel({ shell, screen, onOpen }: { shell: SettingsShell; screen?: string | null; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog.panels"), root = useTranslations("SettingsDialog"), soon = useSoonRows();
  const tenant = shell.tenantId;
  const putBack = usePutBackRow(screen === "danger" && shell.role === "owner" ? tenant : null);
  if (!tenant) return null;
  const fileRow = (kind: string, icon: typeof Download, label: string): SettingsListRow => ({ id: `export-${kind}`, kind: "open", icon, label, value: t("csv"), onSelect: () => void fetchFile(`/api/workspaces/${tenant}/exports/${kind}`) });
  // The approved drawing's Danger zone: hand the ministry on, take the data out first, or close it. All three are the owner's.
  if (screen === "close" && shell.role === "owner") return <CloseMinistryScreen tenantId={tenant} name={shell.ministryName ?? ""} timeZone={shell.timeZone ?? "UTC"} onCancel={() => onOpen("data/danger")} />;
  if (screen === "danger" && shell.role === "owner") return <div className="max-w-xl" data-settings-screen="data/danger"><SettingsList groups={[
    rows("cancelled", putBack),
    rows("ownership", [{ id: "transfer-ownership", kind: "open", icon: KeyRound, leading: <AppTile app={{ icon: ArrowLeftRight, tone: "orange" }} />, label: t("transferOwnership"), chevron: true, onSelect: () => onOpen("members/ownership") }], t("ownershipGroup")),
    rows("before", [{ id: "export-data", kind: "open", icon: Download, leading: <AppTile app={{ icon: Download, tone: "blue" }} />, label: t("exportData"), chevron: true, onSelect: () => onOpen("data") }], t("beforeDeleting")),
    rows("danger-zone", [{ id: "close-ministry", kind: "open", icon: Trash2, leading: <AppTile app={{ icon: Trash2, tone: "rose" }} className="bg-danger-fill [&_svg]:text-danger-fill-foreground" />, label: t("closeMinistry"), detail: t("closeMinistryDetail"), destructive: true, chevron: true, onSelect: () => onOpen("data/close") }], t("dangerZone")),
  ]} /></div>;
  return <div className="max-w-xl"><SettingsList groups={[
    // The export routes answer with a CSV file (Content-Disposition), so a download link click saves it and leaves this page where it is.
    rows("export", [
      { id: "export-people", kind: "open", icon: User, label: t("exportPeople"), value: t("csv"), onSelect: () => saveFile(`/api/workspaces/${tenant}/crm/export?entity=person`) },
      { id: "export-organizations", kind: "open", icon: Building2, label: t("exportOrganizations"), value: t("csv"), onSelect: () => saveFile(`/api/workspaces/${tenant}/crm/export?entity=company`) },
      // Each file follows its screen's permission; the server checks it again.
      ...(can(shell.role ?? "", "campaigns:read") && can(shell.role ?? "", "tasks:read") ? [fileRow("projects", Flag, t("exportProjects"))] : []),
      ...(can(shell.role ?? "", "communities:manage") && shell.features.includes("events") ? [fileRow("events", CalendarCheck, t("exportEvents"))] : []),
      ...(shell.role === "owner" || shell.role === "admin" ? [fileRow("meetings", CalendarCheck, t("exportMeetings"))] : []),
      ...(can(shell.role ?? "", "crm:forms_manage") ? [fileRow("form-answers", TextCursorInput, t("exportAnswers"))] : []),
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
