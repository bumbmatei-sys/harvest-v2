/** Derived from Shadcn UI Kit item profile-block11 (premium), registry retrieved 2026-11-28, approved 2026-11-27 and again on the 5 Dec 2026 phone Settings list: the round avatar with the name and email under it; the rows are list-block2 through the shared SettingsList. Matched to the founder's settings layout reference (docs/design/reference/settings/settings-reference.html, 22 Dec 2026): a card for the open ministry or the person, the Ministry and Personal tabs, the reference's row groups. Local changes: docs/ui-sources.md. */
"use client";
import { useLegalPages } from "@/components/legal/legal-provider";
import { useState } from "react";
import { AtSign, Bell, Building2, CalendarDays, ChartColumn, Church, CircleHelp, CreditCard, Database, DollarSign, FileText, Globe, History, Image as ImageIcon, Info, KeyRound, LayoutGrid, Link2, Lock, LogOut, Mail, MapPin, Network, Palette, ReceiptText, Send, ShieldCheck, SlidersHorizontal, Trash2, UserRound, UserRoundCheck, UsersRound, Workflow, type LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { ProfileAvatar } from "@/components/phone-nav/phone-header";
import { useThemeControls } from "@/components/theme-controls";
import { OrgTile } from "@/components/settings/org-tile";
import { SettingsList, type SettingsListGroup, type SettingsListRow } from "@/components/settings/settings-list";
import { settingsModules } from "@/components/settings/settings-modules";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SettingsViewTabs } from "@/components/settings/settings-view-tabs";
import { useRootHints, type RootHints } from "@/components/settings/use-root-hints";
import type { SettingsShell } from "@/components/settings/settings-host";
import { can } from "@/lib/permissions";
import { connectionParts, type SettingsContext, type SettingsSection, type SettingsSectionId, connectedAccountsHref } from "@/lib/settings-sections";

const modeLabels = { light: "day", dark: "night", system: "system" } as const;
type Row = { id: string; icon: LucideIcon; show: boolean; label?: string; value?: string } & ({ open: string } | { href: string } | { run: () => void } | { soon: true });
type Group = { id: string; rows: Row[] };

/**
 * The founder's layout reference, section by section and row by row (22 Dec 2026). A row shows only to a person who may open it, so permissions stay where they
 * are decided and an empty section disappears. A row with nothing behind it yet says "Coming soon" and opens the Coming soon screen. Without `hints` no value is read (search).
 */
export function useRootRows({ sections, view, shell, hints: needed }: { sections: readonly SettingsSection[]; view: SettingsContext; shell: SettingsShell; hints: boolean }) {
  const t = useTranslations("SettingsDialog"), modes = useTranslations("ComponentsAppearancePicker"), kinds = useTranslations("ComponentsAudienceField"),
    plans = useTranslations("Plans"), languages = useTranslations("Profile"), language = useTranslations("SettingsScreens.account"), calendarCopy = useTranslations("SettingsScreens.calendar");
  const { hydrated, modePreference } = useThemeControls(), legalOn = useLegalPages();
  const has = (id: SettingsSectionId) => sections.some((item) => item.id === id), ministry = view === "ministry";
  const parts = connectionParts(shell.role, shell.features), role = shell.role ?? "";
  const read = needed && ministry, mine = needed && !ministry;
  const hints = useRootHints(shell.email, {
    tenantId: read ? shell.tenantId : undefined, members: read && has("members"), handle: read && has("ministry") && shell.features.includes("linkInBio"),
    page: read && has("ministry"), plan: read && has("plan"), connections: read && has("connections") && parts.social,
    language: mine, calendar: mine && has("calendar"), ministries: mine && has("ministries"),
  });
  const count = (value: number | undefined) => value === undefined ? undefined : String(value);
  const finance = has("ministry") && can(role, "giving:record");
  const communities = shell.settings.communities?.length ?? 0;
  const connectedApps = connectedAccountsHref(shell.tenantId, shell.role, shell.features);
  const groups: Group[] = ministry ? [
    { id: "ministry", rows: [
      { id: "ministry", icon: Building2, show: has("ministry"), open: "ministry", value: shell.audience ? kinds(shell.audience) : undefined },
      { id: "public", icon: AtSign, show: has("ministry"), open: "ministry/public", value: hints.handle ? `@${hints.handle}` : undefined },
      { id: "branding", icon: ImageIcon, show: has("ministry"), open: "ministry/branding" },
      { id: "locations", icon: MapPin, show: has("ministry"), open: "ministry/locations", value: count(hints.locations || undefined) },
    ] },
    { id: "team", rows: [
      { id: "members", icon: UsersRound, show: has("members"), open: "members", value: count(hints.members) },
      { id: "invitations", icon: Mail, show: has("members"), open: "members/invitations", value: hints.invitations ? String(hints.invitations) : undefined },
      { id: "ownership", icon: KeyRound, show: has("members"), open: "members/ownership", value: hints.owner },
    ] },
    { id: "general", rows: [
      { id: "general", icon: SlidersHorizontal, show: has("ministry"), open: "ministry/general", value: shell.timeZone ?? "UTC" },
      { id: "automatic", icon: Workflow, show: has("ministry") && (role === "owner" || role === "admin"), open: "ministry/automatic" },
      { id: "modules", icon: LayoutGrid, show: has("modules"), open: "modules", value: has("modules") ? String(settingsModules.length) : undefined },
      { id: "connections", icon: Link2, show: has("connections"), open: "connections", value: hints.linked ? t("linked", { count: hints.linked }) : undefined },
      { id: "domains", icon: Globe, show: has("domains"), open: "domains" },
    ] },
    { id: "finance", rows: [
      { id: "finance", icon: DollarSign, show: finance, soon: true },
      { id: "payments", icon: CreditCard, show: finance, soon: true },
    ] },
    { id: "organization", rows: [
      { id: "network", icon: Network, show: parts.network, open: "connections/network" },
      parts.referrals ? { id: "referrals", icon: Send, show: true, open: "connections/referrals" } : { id: "referrals", icon: Send, show: has("members"), soon: true },
    ] },
    { id: "subscription", rows: [
      { id: "plan", icon: ChartColumn, show: has("plan"), open: "plan", value: hints.plan ? plans(`names.${hints.plan}`) : undefined },
      { id: "billing", icon: ReceiptText, show: has("plan"), soon: true },
    ] },
    { id: "administration", rows: [
      { id: "data", icon: Database, show: has("data"), open: "data" },
      { id: "audit", icon: History, show: has("data"), soon: true },
      { id: "danger", icon: Trash2, show: has("data") && role === "owner", open: "data/danger" },
    ] },
  ] : [
    { id: "identity", rows: [
      { id: "profile", icon: UserRound, show: has("profile"), open: "profile", value: shell.name },
      { id: "account", icon: UserRoundCheck, show: has("account"), open: "account", value: shell.email },
      { id: "communities", icon: UsersRound, show: has("profile"), open: "profile/communities", value: communities ? String(communities) : undefined },
    ] },
    { id: "preferences", rows: [
      { id: "appearance", icon: Palette, show: has("appearance"), open: "appearance", value: hydrated ? modes(modeLabels[modePreference]) : undefined },
      { id: "notifications", icon: Bell, show: has("notifications"), open: "notifications" },
      { id: "language", icon: Globe, show: has("account"), open: "account/language", value: hints.language === undefined ? undefined : hints.language ? languages(`languages.${hints.language as "en"}`) : language("automatic") },
      has("calendar") ? { id: "calendar", icon: CalendarDays, show: true, open: "calendar", value: hints.calendar === undefined ? undefined : calendarCopy(hints.calendar ? "on" : "off") } : { id: "calendar", icon: CalendarDays, show: true, soon: true },
    ] },
    { id: "privacy", rows: [
      { id: "privacy", icon: ShieldCheck, show: has("privacy"), open: "privacy" },
      { id: "security", icon: Lock, show: has("security"), open: "security" },
      { id: "personal-data", icon: Database, show: has("privacy"), open: "privacy/data" },
    ] },
    { id: "memberships", rows: [
      { id: "ministries", icon: Church, show: has("ministries"), open: "ministries", value: count(hints.ministries) },
      connectedApps ? { id: "apps", icon: Link2, show: true, href: connectedApps } : { id: "apps", icon: Link2, show: true, soon: true },
    ] },
    { id: "activity", rows: [shell.features.includes("catalog") ? { id: "purchases", icon: ReceiptText, show: true, href: "/account/purchases" } : { id: "purchases", icon: ReceiptText, show: true, soon: true }] },
    { id: "support", rows: [
      { id: "help", icon: CircleHelp, show: has("help"), open: "help" },
      legalOn ? { id: "legal", icon: FileText, show: has("help"), open: "help" } : { id: "legal", icon: FileText, show: true, soon: true },
      { id: "about", icon: Info, show: true, soon: true },
    ] },
    { id: "actions", rows: [
      ...(shell.onSignOut ? [{ id: "sign-out", icon: LogOut, show: true, label: t("home.signOut"), run: shell.onSignOut }] : []),
      { id: "delete-account", icon: Trash2, show: true, label: t("home.deleteAccount"), href: "/account/delete" },
    ] },
  ];
  return { hints, groups: groups.map((group) => ({ id: group.id, label: t(`rootGroups.${group.id as "ministry"}`),
    rows: group.rows.filter((row) => row.show).map((row) => ({ ...row, label: row.label ?? t(`rootRows.${row.id as "profile"}`) })) })).filter((group) => group.rows.length > 0) };
}

const destructive = new Set(["danger", "sign-out", "delete-account"]);

/** The card at the top: the open ministry (logo, name, handle, role) in the Ministry view, the person (avatar, name, email) in the Personal one. */
function IdentityCard({ shell, ministry, hints, onSection }: { shell: SettingsShell; ministry: boolean; hints: RootHints; onSection: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), roles = useTranslations("ComponentsAppShell"), kinds = useTranslations("ComponentsAudienceField");
  const name = shell.name || shell.email, title = ministry ? shell.ministryName : name;
  const second = ministry ? (hints.handle ? `@${hints.handle}` : shell.audience ? kinds(shell.audience) : "") : shell.email;
  return <button type="button" className="st-identity text-start" data-settings-profile-card="" onClick={() => onSection(ministry ? "ministry" : "profile")}>
    {ministry ? <OrgTile image={hints.logo} size={49} /> : <ProfileAvatar name={name} size="large" />}
    <span className="min-w-0 flex-1"><span className="st-identity-title truncate">{title}</span><span className="st-identity-sub truncate">{second}</span></span>
    <span className={ministry ? "st-role" : "st-role st-role-personal"} data-settings-role="">{ministry && shell.role ? roles(`roles.${shell.role as "owner"}`) : t("home.personal")}</span>
    <span className="st-chev"><ChevronRight aria-hidden="true" className="size-[17px] rtl:rotate-180" /></span>
  </button>;
}

/**
 * The Settings pop-up on a phone: a card for the open ministry or the person, the Ministry and Personal tabs where the person runs a ministry, then the
 * reference's sections and rows for that view.
 */
export function SettingsHome({ sections, shell, view, onView, onSection }: { sections: readonly SettingsSection[]; shell: SettingsShell; view: SettingsContext; onView: (view: SettingsContext) => void; onSection: (key: string) => void }) {
  const t = useTranslations("SettingsDialog");
  const hasMinistry = sections.some((item) => item.group === "ministry"), ministry = view === "ministry" && hasMinistry;
  const { groups, hints } = useRootRows({ sections, view: ministry ? "ministry" : "personal", shell, hints: true });
  const [leaving, setLeaving] = useState(false);
  const list: SettingsListGroup[] = groups.map((group) => ({ id: group.id, label: group.label, rows: group.rows.map((row): SettingsListRow => {
    const base = { id: row.id, icon: row.icon, label: row.label, destructive: destructive.has(row.id), chevron: true };
    if ("soon" in row) return { ...base, kind: "open", tight: row.id === "audit", value: t("comingSoon"), onSelect: () => onSection(`help/soon/${row.id}`) };
    if ("href" in row) return { ...base, kind: "link", href: row.href };
    if ("run" in row) return { ...base, kind: "open", disabled: shell.signingOut, onSelect: () => setLeaving(true) };
    return { ...base, kind: "open", value: row.value, onSelect: () => onSection(row.open) };
  }) }));
  return <div className="st-main mx-auto w-full max-w-md" data-settings-home="">
    <IdentityCard shell={shell} ministry={ministry} hints={hints} onSection={onSection} />
    {hasMinistry && <SettingsViewTabs view={view} onView={onView} start className="mb-5" />}
    <SettingsList groups={list} />
    <ConfirmDialog tone="neutral" open={leaving} onOpenChange={setLeaving} title={t("home.signOutTitle")} description={t("home.signOutBody")} cancelLabel={t("home.cancel")} confirmLabel={t("home.signOut")}
      onConfirm={() => { setLeaving(false); shell.onSignOut?.(); }} />
  </div>;
}
