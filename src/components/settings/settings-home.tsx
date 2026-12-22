/** Derived from Shadcn UI Kit item profile-block11 (premium), registry retrieved 2026-11-28, approved 2026-11-27 and again on the 5 Dec 2026 phone Settings list: the round avatar with the name and email under it; the rows are list-block2 through the shared SettingsList. Drawn as the founder's settings layout reference (docs/design/reference/settings/settings-reference.html), with the founder's 19 Dec 2026 root lists (nav-reference.html): a card for the open ministry or the person, the Ministry and Personal tabs, one list per view. Local changes: docs/ui-sources.md. */
"use client";
import { Bell, Building2, CalendarSync, ChartColumn, Church, CircleHelp, Database, LayoutGrid, Link2, LogOut, Palette, ShieldCheck, SlidersHorizontal, UserRound, UserRoundCheck, UsersRound, type LucideIcon } from "lucide-react";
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
type Row = { id: string; icon: LucideIcon; section: SettingsSectionId; /** The screen it opens, when not the section itself. */ key?: string; value?: string };

/**
 * The founder's two root lists (19 Dec 2026): seven ministry rows and eight personal ones, everything else inside them. A row appears only when its section is
 * one the viewer may open, so permissions stay where they are decided. Integrations holds what is connected today, which is calendar sync.
 */
function useRootGroups({ sections, view, shell, onSection }: { sections: readonly SettingsSection[]; view: SettingsContext; shell: SettingsShell; onSection: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), modes = useTranslations("ComponentsAppearancePicker"), kinds = useTranslations("ComponentsAudienceField"),
    nav = useTranslations("ComponentsAppShell"), plans = useTranslations("Plans"), calendarCopy = useTranslations("SettingsScreens.calendar");
  const { hydrated, modePreference } = useThemeControls();
  const has = (id: SettingsSectionId) => sections.some((item) => item.id === id), ministry = view === "ministry";
  const hints = useRootHints({
    tenantId: ministry ? shell.tenantId : undefined, members: ministry && has("members"), plan: ministry && has("plan"),
    connections: ministry && has("connections") && connectionParts(shell.role, shell.features).social,
    calendar: !ministry && has("calendar"), ministries: !ministry && has("ministries"),
  });
  const count = (value: number | undefined) => value === undefined ? undefined : String(value);
  const list: Row[] = ministry ? [
    { id: "ministry", icon: Building2, section: "ministry", value: shell.audience ? kinds(shell.audience) : undefined },
    { id: "members", icon: UsersRound, section: "members", value: count(hints.members) },
    { id: "preferences", icon: SlidersHorizontal, section: "ministry", key: "ministry/general", value: shell.timeZone ?? "UTC" },
    { id: "modules", icon: LayoutGrid, section: "modules", value: has("modules") ? String(moduleSetups(shell, t, nav).length) : undefined },
    { id: "connections", icon: Link2, section: "connections", value: hints.linked ? t("linked", { count: hints.linked }) : undefined },
    { id: "plan", icon: ChartColumn, section: "plan", value: hints.plan ? plans(`names.${hints.plan}`) : undefined },
    { id: "data", icon: Database, section: "data" },
  ] : [
    { id: "profile", icon: UserRound, section: "profile", value: shell.name },
    { id: "account", icon: UserRoundCheck, section: "account", value: shell.email },
    { id: "appearance", icon: Palette, section: "appearance", value: hydrated ? modes(modeLabels[modePreference]) : undefined },
    { id: "notifications", icon: Bell, section: "notifications" },
    { id: "privacy", icon: ShieldCheck, section: "privacy" },
    { id: "ministries", icon: Church, section: "ministries", value: count(hints.ministries) },
    { id: "integrations", icon: CalendarSync, section: "calendar", value: hints.calendar === undefined ? undefined : calendarCopy(hints.calendar ? "on" : "off") },
    { id: "help", icon: CircleHelp, section: "help" },
  ];
  const rows: SettingsListRow[] = list.filter((row) => has(row.section)).map((row) => ({ id: row.id, kind: "open", icon: row.icon, label: t(`rootRows.${row.id as "profile"}`), value: row.value, onSelect: () => onSection(row.key ?? row.section) }));
  return [{ id: view, rows }] satisfies SettingsListGroup[];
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
 * view's one list, with Sign out as a plain action under the personal one.
 */
export function SettingsHome({ sections, shell, view, onView, onSection }: { sections: readonly SettingsSection[]; shell: SettingsShell; view: SettingsContext; onView: (view: SettingsContext) => void; onSection: (key: string) => void }) {
  const hasMinistry = sections.some((item) => item.group === "ministry"), ministry = view === "ministry" && hasMinistry;
  const t = useTranslations("SettingsDialog");
  const groups = useRootGroups({ sections, view: ministry ? "ministry" : "personal", shell, onSection });
  return <div className="st-main mx-auto w-full max-w-md" data-settings-home="">
    <IdentityCard key={ministry ? "ministry" : "personal"} shell={shell} ministry={ministry} onSection={onSection} />
    {hasMinistry && <SettingsViewTabs view={view} onView={onView} start className="mb-5" />}
    <SettingsList groups={groups} />
    {!ministry && shell.onSignOut && <div className="st-stack"><button type="button" className="st-textbtn st-danger" data-settings-signout="" disabled={shell.signingOut} onClick={shell.onSignOut}><LogOut aria-hidden="true" className="size-4" />{t("home.signOut")}</button></div>}
  </div>;
}
