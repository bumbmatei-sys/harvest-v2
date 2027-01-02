import { Bell, Building2, Cable, CalendarSync, CircleHelp, Database, Gauge, Globe, LayoutGrid, Lock, Palette, Bookmark, Church, ShieldCheck, UserRound, UserRoundCog, UsersRound, type LucideIcon } from "lucide-react";
import { can } from "./permissions";
import type { NavFeature } from "./navigation";

/**
 * The Settings pop-up (profile menu), founder-approved structure of 20 Nov: You (Profile, Account, Appearance: founder request 3 Dec 2026) and Ministry (Ministry details, Members: 5 Dec 2026, Church network: 10 Dec 2026, owners only, Referrals: 10 Dec 2026, Connections, CRM).
 * A section appears only when it already has a screen: Privacy and data and Plan billing (checkout) are not built and are not listed. Plan and usage (13 Dec 2026, owners only) is listed.
 * Presentation only: every route and API behind a section still enforces its own permissions.
 */
export const settingsSectionIds = ["profile", "account", "appearance", "notifications", "calendar", "ministries", "privacy", "security", "ministry", "plan", "members", "connections", "domains", "modules", "data", "saved", "help"] as const;
export type SettingsSectionId = typeof settingsSectionIds[number];
/** The reference layout (docs/design/settings/settings-reference.html, 18 Dec 2026): You, Ministry (in a ministry), Your activity (the personal view) and Support. */
export type SettingsGroupId = "you" | "ministry" | "activity" | "support";
/** Which view of the Settings home a section belongs to: the open ministry's, or the person's own (free app) view. `both` shows in either. */
export type SettingsContext = "ministry" | "personal";
export type SettingsSection = { id: SettingsSectionId; group: SettingsGroupId; icon: LucideIcon; /** Absent: shown in both views. */ context?: SettingsContext };
/** What the server tells the shell about the settings screens that exist: communities the person can edit a profile in, and the non-production test credential. */
export type ShellSettings = { /** Where to write for help, from the deploy settings. */ supportEmail?: string | null; /** Help's reports, news and known issues are on (off in production until the collection gate). */ help?: { version: string }; communities?: readonly { slug: string; name: string; /** Members may message each other there, so the person has that choice. */ memberMessages?: boolean }[]; /** Community events exist, so the Calendar page works. */ calendar?: boolean; /** Response preferences exist (synthetic intake on). */ rights?: boolean; /** The ministers directory is open, so the person's own serving listing can be set. */ ministers?: boolean; /** The viewer's own id, for the link to their profile page; present with `communities`. */ userId?: string; /** The viewer's own id, shown read only on the Account screen. */ accountId?: string; socialTestCredential?: string };

const all: readonly (SettingsSection & { visible: (viewer: SettingsViewer) => boolean })[] = [
  { id: "profile", group: "you", icon: UserRound, visible: () => true },
  { id: "account", group: "you", icon: UserRoundCog, visible: () => true },
  // Day/Night/System and the theme for everyone; the ministry theme inside it for owners and admins of an open ministry.
  { id: "appearance", group: "you", icon: Palette, visible: () => true },
  { id: "notifications", group: "you", icon: Bell, visible: () => true },
  { id: "calendar", group: "you", icon: CalendarSync, visible: ({ settings }) => settings.calendar === true },
  // Ministries the person belongs to (the list the account menu uses), with a way to start one.
  { id: "ministries", group: "you", icon: Church, visible: () => true },
  { id: "privacy", group: "you", icon: ShieldCheck, visible: () => true },
  { id: "security", group: "you", icon: Lock, visible: () => true },
  { id: "ministry", group: "ministry", icon: Building2, visible: ({ staff }) => staff },
  // Plan and usage (13 Dec 2026, owners only): the ministry's plan and each meter's usage; reads refuse everyone else (plan:read is owner only). No purchase yet.
  { id: "plan", group: "ministry", icon: Gauge, visible: ({ staff, role }) => staff && can(role ?? "", "plan:read") },
  // Members (5 Dec 2026): who is in the ministry and what each person can open; owners and admins only, as every access and invitation route (members:write).
  { id: "members", group: "ministry", icon: UsersRound, visible: ({ staff, role }) => staff && can(role ?? "", "members:write") },
  // Connections (Church network and Referrals live under it, founder 11 Dec 2026): the social accounts for those who can connect them, the church network for owners and the referral liaisons for owners and admins while referrals are on.
  { id: "connections", group: "ministry", icon: Cable, visible: ({ staff, role, features }) => staff && connectionsVisible(role, features) },
  // Domains: sending-domain management moved from Newsletter Sender (matching docs/prd/harvest-domain-management.md placement).
  { id: "domains", group: "ministry", icon: Globe, visible: ({ staff, role, features }) => staff && features.includes("newsletter") && can(role ?? "", "newsletter:delivery") },
  // Applications (module setup): the setup pages each module already has (CRM fields and pipelines, Social inbox hours, Newsletter sender, Giving receipts, Connect).
  { id: "modules", group: "ministry", icon: LayoutGrid, visible: ({ staff }) => staff },
  // Data and security: the CRM export and import that exist today (other exports, Recently deleted and the retention setting have no backing).
  { id: "data", group: "ministry", icon: Database, visible: ({ staff, role }) => staff && can(role ?? "", "crm:export") },
  { id: "saved", group: "activity", icon: Bookmark, context: "personal", visible: () => true },
  { id: "help", group: "support", icon: CircleHelp, visible: () => true },
];
/**
 * Where a person links and unlinks their own email, calendar and files accounts: the open ministry's Mail screen, for someone who has it.
 * Null when nothing is open or their role has no Office tools; the row then says "Coming soon".
 */
export const connectedAccountsHref = (tenantId: string | null | undefined, role: string | undefined, features: readonly NavFeature[]) =>
  tenantId && features.includes("office") && can(role ?? "", "office:mail") ? `/workspaces/${tenantId}/mail` : null;
/** What the Connections section holds for a role: social accounts, the church network (owners) and referral liaisons (owners and admins, while on). */
export const connectionParts = (role: string | undefined, features: readonly NavFeature[]) => ({
  social: features.includes("social") && can(role ?? "", "social:connect"),
  network: role === "owner",
  referrals: can(role ?? "", "members:write") && features.includes("churchReferrals"),
});
const connectionsVisible = (role: string | undefined, features: readonly NavFeature[]) => Object.values(connectionParts(role, features)).some(Boolean);
export type SettingsViewer = { role?: string; /** True when a ministry is open and the viewer is its owner or admin. */ staff: boolean; features: readonly NavFeature[]; settings: ShellSettings };
export const settingsGroups: readonly SettingsGroupId[] = ["you", "ministry", "activity", "support"];

export function settingsViewer({ role, hasMinistry, features = [], settings = {} }: { role?: string; hasMinistry: boolean; features?: readonly NavFeature[]; settings?: ShellSettings }): SettingsViewer {
  return { role, staff: hasMinistry && role !== undefined && can(role, "settings:write"), features, settings };
}
/** Sections the viewer can open, in display order. Owners and admins see Ministry; every other role sees only You. */
export function resolveSettingsSections(viewer: SettingsViewer): SettingsSection[] {
  return all.filter((section) => section.visible(viewer)).map(({ id, group, icon, context }) => ({ id, group, icon, ...(context ? { context } : {}) }));
}
/** The sections of one view: the ministry view omits Your activity; the personal view omits the Ministry group. */
export function sectionsForContext(sections: readonly SettingsSection[], context: SettingsContext): SettingsSection[] {
  return sections.filter((section) => (context === "ministry" ? section.group !== "activity" : section.group !== "ministry"));
}
/** The section a `?settings=` value opens: the named one when the viewer may see it, else the first available, else null (nothing to open). */
export function openSection(value: string | null, sections: readonly SettingsSection[]): SettingsSectionId | null {
  if (value === null) return null;
  return sections.find((section) => section.id === value)?.id ?? sections[0]?.id ?? null;
}
export const settingsParam = "settings";
/**
 * The screens one level below a section (Settings rework, Dec 2026): `?settings=account/email`. The section page itself is the reference's screen of that name
 * (Profile's personal details, Account's rows) and opens its screens from rows. Purchases and receipts are an Account screen, Community profiles a Profile screen.
 */
export const settingsScreens = {
  profile: ["communities"],
  account: ["email", "language", "purchases"],
  ministry: ["public", "branding", "locations", "general", "social", "church", "automatic", "listing"],
  help: ["faq", "start", "soon", "report", "idea", "sent", "reports", "news", "issues"],
  privacy: ["data", "blocked"],
  security: ["devices"],
  modules: ["crm", "projects", "finance", "giving", "events", "communities", "courses", "store", "social", "publishing", "newsletter", "connect", "chat", "volunteers", "files", "website"],
  members: ["member", "invitations", "ownership"],
  ministries: ["membership"],
  connections: ["social", "network", "referrals"],
  data: ["danger", "close"],
} as const satisfies Partial<Record<SettingsSectionId, readonly string[]>>;
export type SettingsScreenKey = { [S in keyof typeof settingsScreens]: `${S}/${typeof settingsScreens[S][number]}` }[keyof typeof settingsScreens];
export const screensOf = (section: SettingsSectionId): readonly string[] => (settingsScreens as Partial<Record<SettingsSectionId, readonly string[]>>)[section] ?? [];
/** Whether this viewer may open a screen: the Danger zone is the owner's, and each part of Connections follows its own rule (the same as the rows). */
export function screenAllowed(key: string, role: string | undefined, features: readonly NavFeature[], audience?: string | null) {
  if (key === "ministry/church") return audience === "church";
  if (key === "ministry/listing") return audience === "ministry_nonprofit" || audience === "evangelist_missionary";
  if (key === "data/danger" || key === "data/close") return role === "owner";
  if (key === "ministry/automatic") return role === "owner" || role === "admin";
  const [section, screen] = key.split("/");
  if (section !== "connections" || !screen) return true;
  return connectionParts(role, features)[screen as "social" | "network" | "referrals"];
}
/**
 * `account/email` into its section and screen; a value without a known screen has none. A screen can open one item (`ministry/locations/<id>` is that location's
 * details): the rest of the value is the `detail`. The section is not checked here (see openSection).
 */
export function splitSettingsKey(value: string | null): { section: string | null; screen: string | null; detail: string | null } {
  if (value === null) return { section: null, screen: null, detail: null };
  // The old Purchases and receipts row is now an Account screen: a saved link to `?settings=purchases` still lands there.
  if (value === "purchases") return { section: "account", screen: "purchases", detail: null };
  // Church network and Referrals moved under Connections: saved links to the old sections still land on their screens.
  if (value === "churchNetwork") return { section: "connections", screen: "network", detail: null };
  if (value === "referrals") return { section: "connections", screen: "referrals", detail: null };
  const [section, screen = null, ...rest] = value.split("/");
  const known = screen !== null && screensOf(section as SettingsSectionId).includes(screen);
  return { section, screen: known ? screen : null, detail: known && rest.length > 0 && rest.join("/") ? rest.join("/") : null };
}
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
  } as const;
  // "ministryAdministration" has no switch: its only notice (an ownership transfer) is always told.
  return (["communities", "office", "social", "taskAssignments", "volunteers"] as const).filter((area) => shown[area]);
}
