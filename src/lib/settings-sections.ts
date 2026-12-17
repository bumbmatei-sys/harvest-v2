import { BookUser, Building2, Cable, Gauge, Network, Palette, UserRound, UserRoundCog, UsersRound, Waypoints, type LucideIcon } from "lucide-react";
import { can } from "./permissions";
import type { NavFeature } from "./navigation";

/**
 * The Settings pop-up (profile menu), founder-approved structure of 20 Nov: You (Profile, Account, Appearance: founder request 3 Dec 2026) and Ministry (Ministry details, Members: 5 Dec 2026, Church network: 10 Dec 2026, owners only, Referrals: 10 Dec 2026, Connections, CRM).
 * A section appears only when it already has a screen: Privacy and data and Plan billing (checkout) are not built and are not listed. Plan and usage (13 Dec 2026, owners only) is listed.
 * Presentation only: every route and API behind a section still enforces its own permissions.
 */
export const settingsSectionIds = ["profile", "account", "appearance", "ministry", "plan", "members", "churchNetwork", "referrals", "connections", "crm"] as const;
export type SettingsSectionId = typeof settingsSectionIds[number];
export type SettingsGroupId = "you" | "ministry";
export type SettingsSection = { id: SettingsSectionId; group: SettingsGroupId; icon: LucideIcon };
/** What the server tells the shell about the settings screens that exist: communities the person can edit a profile in, and the non-production test credential. */
export type ShellSettings = { communities?: readonly { slug: string; name: string }[]; /** The viewer's own id, for the link to their profile page; present with `communities`. */ userId?: string; socialTestCredential?: string };

const all: readonly (SettingsSection & { visible: (viewer: SettingsViewer) => boolean })[] = [
  { id: "profile", group: "you", icon: UserRound, visible: ({ settings }) => settings.communities !== undefined },
  { id: "account", group: "you", icon: UserRoundCog, visible: () => true },
  // Day/Night/System and the theme for everyone; the ministry theme inside it for owners and admins of an open ministry.
  { id: "appearance", group: "you", icon: Palette, visible: () => true },
  { id: "ministry", group: "ministry", icon: Building2, visible: ({ staff }) => staff },
  // Plan and usage (13 Dec 2026, owners only): the ministry's plan and each meter's usage; reads refuse everyone else (plan:read is owner only). No purchase yet.
  { id: "plan", group: "ministry", icon: Gauge, visible: ({ staff, role }) => staff && can(role ?? "", "plan:read") },
  // Members (5 Dec 2026): who is in the ministry and what each person can open; owners and admins only, as every access and invitation route (members:write).
  { id: "members", group: "ministry", icon: UsersRound, visible: ({ staff, role }) => staff && can(role ?? "", "members:write") },
  // Church network (F2 screens, 10 Dec 2026): links with other churches; owners only, as the church network routes (a ministry owner requests, accepts and unlinks).
  { id: "churchNetwork", group: "ministry", icon: Network, visible: ({ staff, role }) => staff && role === "owner" },
  // Referrals (HC-18 screens, 10 Dec 2026): the referral liaisons; owners and admins, as the liaison route; only while synthetic referrals are on (never in production).
  { id: "referrals", group: "ministry", icon: Waypoints, visible: ({ staff, role, features }) => staff && can(role ?? "", "members:write") && features.includes("churchReferrals") },
  { id: "connections", group: "ministry", icon: Cable, visible: ({ staff, role, features }) => staff && features.includes("social") && can(role ?? "", "social:connect") },
  { id: "crm", group: "ministry", icon: BookUser, visible: ({ staff }) => staff },
];
export type SettingsViewer = { role?: string; /** True when a ministry is open and the viewer is its owner or admin. */ staff: boolean; features: readonly NavFeature[]; settings: ShellSettings };
export const settingsGroups: readonly SettingsGroupId[] = ["you", "ministry"];

export function settingsViewer({ role, hasMinistry, features = [], settings = {} }: { role?: string; hasMinistry: boolean; features?: readonly NavFeature[]; settings?: ShellSettings }): SettingsViewer {
  return { role, staff: hasMinistry && role !== undefined && can(role, "settings:write"), features, settings };
}
/** Sections the viewer can open, in display order. Owners and admins see Ministry; every other role sees only You. */
export function resolveSettingsSections(viewer: SettingsViewer): SettingsSection[] {
  return all.filter((section) => section.visible(viewer)).map(({ id, group, icon }) => ({ id, group, icon }));
}
/** The section a `?settings=` value opens: the named one when the viewer may see it, else the first available, else null (nothing to open). */
export function openSection(value: string | null, sections: readonly SettingsSection[]): SettingsSectionId | null {
  if (value === null) return null;
  return sections.find((section) => section.id === value)?.id ?? sections[0]?.id ?? null;
}
export const settingsParam = "settings";
/** `?settings=home`: the phone Settings list (every section as a row). On desktop it opens the first section, like any unknown value. */
export const settingsHome = "home";
/** Below 768px the pop-up is a full-screen list and each section a full-screen view; from 768px the side list sits beside the section. */
export const phoneSettingsQuery = "(max-width: 767.98px)";
/** Whether the viewer gets the task reminder switches on the phone Settings list: a ministry is open and they can read tasks (the notifications route's check). */
export const showsTaskReminders = ({ hasMinistry, role }: { hasMinistry: boolean; role?: string }) => hasMinistry && can(role ?? "", "tasks:read");
/**
 * The notification areas the phone Settings list offers (Harvest Mobile M21, founder approval of 11 Dec 2026; Eden 38): each area only where the viewer
 * can reach that area's screens (its feature is on and their role reads it), so nobody sees a switch for notices they never get. The route accepts
 * every area for every member; this only trims the list.
 */
export function notificationAreasFor({ role, features }: { role?: string; features: readonly NavFeature[] }) {
  const has = (permission: Parameters<typeof can>[1]) => can(role ?? "", permission);
  const shown = {
    communities: features.includes("communities") && has("communities:read"),
    office: features.includes("office") && has("office:mail"),
    social: features.includes("social") && has("social:inbox"),
    taskAssignments: has("tasks:read"),
    volunteers: has("volunteers:read"),
    ministryAdministration: has("settings:write"),
  } as const;
  return (["communities", "office", "social", "taskAssignments", "volunteers", "ministryAdministration"] as const).filter((area) => shown[area]);
}
