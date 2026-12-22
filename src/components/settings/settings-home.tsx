/** Derived from Shadcn UI Kit item profile-block11 (premium), registry retrieved 2026-11-28, approved 2026-11-27 and again on the 5 Dec 2026 phone Settings list: the round avatar with the name and email under it; the rows are list-block2 through the shared SettingsList. Matched to the founder's settings layout reference (docs/design/reference/settings/settings-reference.html, 22 Dec 2026): a card for the open ministry or the person, the Ministry and Personal tabs, the reference's row groups. Local changes: docs/ui-sources.md. */
"use client";
import { AtSign, Bell, Building2, CalendarSync, ChartColumn, Church, CircleHelp, Database, Globe, Image as ImageIcon, KeyRound, LayoutGrid, Link2, Lock, LogOut, Mail, MapPin, Palette, ShieldCheck, SlidersHorizontal, Trash2, UserRound, UserRoundCheck, UsersRound, type LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import UserAvatar from "@/components/user-avatar";
import { useThemeControls } from "@/components/theme-controls";
import { OrgTile } from "@/components/settings/org-tile";
import { SettingsList, type SettingsListGroup, type SettingsListRow } from "@/components/settings/settings-list";
import { moduleSetups } from "@/components/settings/settings-more-panels";
import { SettingsViewTabs } from "@/components/settings/settings-view-tabs";
import { useRootHints } from "@/components/settings/use-root-hints";
import type { SettingsShell } from "@/components/settings/settings-host";
import { connectionParts, type SettingsContext, type SettingsSection, type SettingsSectionId } from "@/lib/settings-sections";

const modeLabels = { light: "day", dark: "night", system: "system" } as const;
type Entry = { id: string; icon: LucideIcon; section: SettingsSectionId; key?: string; value?: string };

/** The reference's two root lists. A row appears only when its section is one the viewer may open, so permissions stay where they are decided. */
function useRootGroups({ sections, view, shell, onSection }: { sections: readonly SettingsSection[]; view: SettingsContext; shell: SettingsShell; onSection: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), modes = useTranslations("ComponentsAppearancePicker"), kinds = useTranslations("ComponentsAudienceField"),
    nav = useTranslations("ComponentsAppShell"), plans = useTranslations("Plans"), languages = useTranslations("Profile"), language = useTranslations("SettingsScreens.account"), calendarCopy = useTranslations("SettingsScreens.calendar");
  const { hydrated, modePreference } = useThemeControls();
  const has = (id: SettingsSectionId) => sections.some((item) => item.id === id), ministry = view === "ministry";
  const parts = connectionParts(shell.role, shell.features);
  const hints = useRootHints({
    tenantId: ministry ? shell.tenantId : undefined, members: ministry && has("members"), handle: ministry && has("ministry") && shell.features.includes("linkInBio"),
    page: ministry && has("ministry"), plan: ministry && has("plan"), connections: ministry && has("connections") && parts.social,
    language: !ministry, calendar: !ministry && has("calendar"), ministries: !ministry && has("ministries"),
  });
  const count = (value: number | undefined) => value === undefined ? undefined : String(value);
  const communities = shell.settings.communities?.length ?? 0;
  const rows = (entries: (Entry | false)[]): SettingsListRow[] => entries.flatMap((entry) => {
    if (!entry || !has(entry.section)) return [];
    const key = entry.key ?? entry.section;
    const label = entry.key ? t(`screens.${entry.key as "account/language"}`) : t(`rootRows.${entry.id as "profile"}`);
    return [{ id: entry.id, kind: "open" as const, icon: entry.icon, label, value: entry.value, onSelect: () => onSection(key) }];
  });
  const group = (id: string, list: SettingsListRow[]): SettingsListGroup => ({ id, label: t(`rootGroups.${id as "ministry"}`), rows: list });
  if (ministry) {
    const modules = has("modules") ? moduleSetups(shell, t, nav).length : 0;
    return [
      group("ministry", rows([
        { id: "ministry", icon: Building2, section: "ministry", value: shell.audience ? kinds(shell.audience) : undefined },
        { id: "public", icon: AtSign, section: "ministry", key: "ministry/public", value: hints.handle ? `@${hints.handle}` : undefined },
        { id: "branding", icon: ImageIcon, section: "ministry", key: "ministry/branding" },
        { id: "locations", icon: MapPin, section: "ministry", key: "ministry/locations", value: count(hints.locations) },
      ])),
      group("team", rows([
        { id: "members", icon: UsersRound, section: "members", value: count(hints.members) },
        { id: "invitations", icon: Mail, section: "members", key: "members/invitations", value: hints.invitations ? String(hints.invitations) : undefined },
        { id: "ownership", icon: KeyRound, section: "members", key: "members/ownership", value: hints.owner },
      ])),
      group("workspace", rows([
        { id: "general", icon: SlidersHorizontal, section: "ministry", key: "ministry/general", value: shell.timeZone ?? "UTC" },
        { id: "modules", icon: LayoutGrid, section: "modules", value: count(modules) },
        { id: "connections", icon: Link2, section: "connections", value: hints.linked ? t("linked", { count: hints.linked }) : undefined },
      ])),
      group("subscription", rows([{ id: "plan", icon: ChartColumn, section: "plan", value: hints.plan ? plans(`names.${hints.plan}`) : undefined }])),
      group("administration", rows([{ id: "data", icon: Database, section: "data" }])),
    ];
  }
  const actions: SettingsListRow[] = [
    ...(shell.onSignOut ? [{ id: "sign-out", kind: "open" as const, icon: LogOut, label: t("home.signOut"), destructive: true, chevron: true, disabled: shell.signingOut, onSelect: shell.onSignOut }] : []),
    { id: "delete-account", kind: "link" as const, icon: Trash2, label: t("home.deleteAccount"), href: "/account/delete", destructive: true, chevron: true },
  ];
  return [
    group("identity", rows([
      { id: "profile", icon: UserRound, section: "profile", value: shell.name },
      { id: "account", icon: UserRoundCheck, section: "account", value: shell.email },
      communities > 0 && { id: "communities", icon: UsersRound, section: "profile", key: "profile/communities", value: String(communities) },
    ])),
    group("preferences", rows([
      { id: "appearance", icon: Palette, section: "appearance", value: hydrated ? modes(modeLabels[modePreference]) : undefined },
      { id: "notifications", icon: Bell, section: "notifications" },
      { id: "language", icon: Globe, section: "account", key: "account/language", value: hints.language === undefined ? undefined : hints.language ? languages(`languages.${hints.language as "en"}`) : language("automatic") },
      { id: "calendar", icon: CalendarSync, section: "calendar", value: hints.calendar === undefined ? undefined : calendarCopy(hints.calendar ? "on" : "off") },
    ])),
    group("privacy", rows([
      { id: "privacy", icon: ShieldCheck, section: "privacy" },
      { id: "security", icon: Lock, section: "security" },
      { id: "personal-data", icon: Database, section: "privacy", key: "privacy/data" },
    ])),
    group("memberships", rows([{ id: "ministries", icon: Church, section: "ministries", value: count(hints.ministries) }])),
    group("support", rows([{ id: "help", icon: CircleHelp, section: "help" }])),
    group("actions", actions),
  ];
}

/** The card at the top: the open ministry (logo, name, handle, role) in the Ministry view, the person (avatar, name, email) in the Personal one. */
function IdentityCard({ shell, ministry, onSection }: { shell: SettingsShell; ministry: boolean; onSection: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), roles = useTranslations("ComponentsAppShell"), kinds = useTranslations("ComponentsAudienceField");
  const hints = useRootHints({ tenantId: ministry ? shell.tenantId : undefined, handle: ministry && shell.features.includes("linkInBio"), page: ministry });
  const name = shell.name || shell.email, title = ministry ? shell.ministryName : name;
  const second = ministry ? (hints.handle ? `@${hints.handle}` : shell.audience ? kinds(shell.audience) : "") : shell.email;
  return <button type="button" className="st-identity text-start" data-settings-profile-card="" onClick={() => onSection(ministry ? "ministry" : "profile")}>
    {ministry ? <OrgTile image={hints.logo} size={49} /> : <UserAvatar name={name} className="size-[49px]" />}
    <span className="min-w-0 flex-1"><span className="st-identity-title truncate">{title}</span><span className="st-identity-sub truncate">{second}</span></span>
    <span className={ministry ? "st-role" : "st-role st-role-personal"} data-settings-role="">{ministry && shell.role ? roles(`roles.${shell.role as "owner"}`) : t("home.personal")}</span>
    <span className="st-chev"><ChevronRight aria-hidden="true" className="size-[17px] rtl:rotate-180" /></span>
  </button>;
}

/**
 * The Settings pop-up on a phone: a card for the open ministry or the person, the Ministry and Personal tabs where the person runs a ministry, then the
 * reference's rows: Ministry, Team, Workspace, Subscription and Administration, or Identity, Preferences, Privacy, Memberships, Support and Account actions.
 */
export function SettingsHome({ sections, shell, view, onView, onSection }: { sections: readonly SettingsSection[]; shell: SettingsShell; view: SettingsContext; onView: (view: SettingsContext) => void; onSection: (key: string) => void }) {
  const hasMinistry = sections.some((item) => item.group === "ministry"), ministry = view === "ministry" && hasMinistry;
  const groups = useRootGroups({ sections, view: ministry ? "ministry" : "personal", shell, onSection });
  return <div className="st-main mx-auto w-full max-w-md" data-settings-home="">
    <IdentityCard key={ministry ? "ministry" : "personal"} shell={shell} ministry={ministry} onSection={onSection} />
    {hasMinistry && <SettingsViewTabs view={view} onView={onView} start className="mb-5" />}
    <SettingsList groups={groups} />
  </div>;
}
