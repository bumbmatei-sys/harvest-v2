import { BookOpen, Bookmark, Calendar, CalendarCheck, ChartColumn, Church, Cloud, FileText, FolderKanban, GraduationCap, Globe, HandHeart, Heart, Inbox, LayoutGrid, ListChecks, Mail, MessagesSquare, NotebookPen, Send, Settings, ShoppingBag, TextCursorInput, UsersRound, Library, House, Compass, HeartHandshake, CalendarDays, type LucideIcon } from "lucide-react";
import { navEntries, visibleTo, type NavEntry, type NavFeature } from "./navigation";
import type { Audience } from "./audience";

/**
 * The phone app grid's apps (founder's navigation reference, 19 Dec 2026). The ids are what a person's Home favorites store (home_layouts.favorites, 0263),
 * so the database check and `src/lib/home-layout.ts` use this list; a unit test keeps the SQL and the list equal. People is a dock destination as well
 * and can still be a favorite.
 */
export const ministryAppIds = ["people", "projects", "tasks", "calendar", "finance", "giving", "social", "newsletter", "forms", "communities", "courses", "store", "events", "docs", "files", "website", "reports"] as const;
export type MinistryAppId = typeof ministryAppIds[number];
/** The ministry grid's tools (People is a dock destination, not a tool), in the founder's order. */
export const ministryToolIds = ministryAppIds.filter((id): id is Exclude<MinistryAppId, "people"> => id !== "people");
/** Favorites a person sees before choosing their own: the founder's default order, People, Projects, Finance, Social; the ministry type reorders it (see `defaultFavorites`). */
export const defaultMinistryFavorites: readonly MinistryAppId[] = ["people", "projects", "finance", "social"];
/** Ministry type from onboarding orders the default favorites and tools (founder README, 19 Dec 2026). */
export function defaultFavorites(audience: string | null | undefined): readonly MinistryAppId[] {
  if (audience === "church") return ["people", "calendar", "giving", "communities"];
  if (audience === "ministry_nonprofit") return ["people", "projects", "giving", "finance"];
  if (audience === "evangelist_missionary") return ["people", "projects", "finance", "social"];
  if (audience === "creator") return ["people", "courses", "store", "social"];
  return defaultMinistryFavorites;
}

/** The tile colours of the grid, favorites and lists (theme tokens `--hv-tile-*`, theme-registry.ts), cycling like the founder's reference. */
export type PhoneTone = "blue" | "violet" | "rose" | "teal" | "orange" | "gold" | "slate" | "green";
export type PhoneApp = { id: string; /** Key under ComponentsAppShell.phoneApps. */ label: string; icon: LucideIcon; tone: PhoneTone; href: string; active: boolean };
type AppDef = { id: MinistryAppId | "inbox"; label: string; icon: LucideIcon; tone: PhoneTone; /** Registry entries the app opens, first one this viewer can see wins; any of them makes the app active. */ entryIds: readonly string[] };
/** The ministry's apps: each one opens the first registry page this person can see (role, area, audience, enabled module), so the grid never shows a dead link. */
export const ministryAppDefs: readonly AppDef[] = [
  { id: "people", label: "people", icon: UsersRound, tone: "blue", entryIds: ["people", "companies", "pipelines"] },
  { id: "inbox", label: "inbox", icon: Inbox, tone: "blue", entryIds: ["mail", "inbox"] },
  { id: "projects", label: "projects", icon: FolderKanban, tone: "blue", entryIds: ["campaigns"] },
  { id: "tasks", label: "tasks", icon: ListChecks, tone: "violet", entryIds: ["tasks"] },
  { id: "calendar", label: "calendar", icon: Calendar, tone: "rose", entryIds: ["calendar"] },
  { id: "finance", label: "finance", icon: ChartColumn, tone: "green", entryIds: ["ledger", "ledgerBudget"] },
  { id: "giving", label: "giving", icon: Heart, tone: "rose", entryIds: ["fundraising", "gifts", "recurringGifts", "waysToGive"] },
  { id: "social", label: "social", icon: Send, tone: "violet", entryIds: ["socialPublish", "planner", "socialDashboard", "socialAnalytics", "autoDm", "ads"] },
  { id: "newsletter", label: "newsletter", icon: Mail, tone: "orange", entryIds: ["newsletterCampaigns", "newsletterDashboard", "newsletterAutomations", "newsletterAudience"] },
  { id: "forms", label: "forms", icon: TextCursorInput, tone: "violet", entryIds: ["crmForms"] },
  { id: "communities", label: "communities", icon: MessagesSquare, tone: "teal", entryIds: ["communities"] },
  { id: "courses", label: "courses", icon: BookOpen, tone: "blue", entryIds: ["courses"] },
  { id: "store", label: "store", icon: ShoppingBag, tone: "orange", entryIds: ["storeDashboard", "products", "storeAccess"] },
  { id: "events", label: "events", icon: CalendarCheck, tone: "gold", entryIds: ["events"] },
  { id: "docs", label: "docs", icon: FileText, tone: "blue", entryIds: ["documents"] },
  { id: "files", label: "files", icon: Cloud, tone: "gold", entryIds: ["files"] },
  { id: "website", label: "website", icon: Globe, tone: "teal", entryIds: ["churchProfile", "linkInBio", "articles"] },
  { id: "reports", label: "reports", icon: ChartColumn, tone: "violet", entryIds: ["crmReports"] },
];

export type PhoneAppViewer = { tenantId: string; role?: string; audience?: Audience | null; features?: readonly NavFeature[]; pathname: string };
const entryById = new Map<string, NavEntry>(navEntries.map((entry) => [entry.id, entry]));
export const phoneAppDef = (id: string) => ministryAppDefs.find((def) => def.id === id);
function resolveApp(def: AppDef, viewer: PhoneAppViewer): PhoneApp | null {
  const entries = def.entryIds.map((id) => entryById.get(id)).filter((entry): entry is NavEntry => entry !== undefined);
  const open = entries.find((entry) => visibleTo(entry, viewer.role, viewer.audience, viewer.features ?? []));
  if (!open) return null;
  return { id: def.id, label: def.label, icon: def.icon, tone: def.tone, href: `/workspaces/${viewer.tenantId}${open.path}`, active: entries.some((entry) => entry.match(viewer.pathname)) };
}
/** The ministry dock and grid for one viewer. `dock` is Home, Inbox, People; `tools` the grid (People excluded), only what this person can open. */
export function resolveMinistryApps(viewer: PhoneAppViewer): { home: PhoneApp; dock: PhoneApp[]; tools: PhoneApp[]; all: PhoneApp[] } {
  const home: PhoneApp = { id: "home", label: "home", icon: House, tone: "blue", href: `/workspaces/${viewer.tenantId}/home`, active: /^\/workspaces\/[^/]+\/home(\/|$)/.test(viewer.pathname) };
  const resolved = ministryAppDefs.map((def) => resolveApp(def, viewer));
  const byId = (id: string) => resolved.find((app) => app?.id === id) ?? null;
  const dock = [home, byId("inbox"), byId("people")].filter((app): app is PhoneApp => app !== null);
  const tools = ministryToolIds.map((id) => byId(id)).filter((app): app is PhoneApp => app !== null);
  return { home, dock, tools, all: [byId("people"), ...tools].filter((app): app is PhoneApp => app !== null) };
}
/** Favorites for Home: the person's saved choice limited to what they can open, else the ministry type's defaults they can open. */
export function resolveFavorites(saved: readonly string[] | null, audience: string | null | undefined, openable: readonly PhoneApp[]): PhoneApp[] {
  const ids = (saved ?? defaultFavorites(audience)) as readonly string[];
  return ids.map((id) => openable.find((app) => app.id === id)).filter((app): app is PhoneApp => app !== undefined);
}

/** The personal app's dock and grid (founder's reference). A tool without a screen yet has no href and is shown disabled, never invented. */
export type PersonalApp = { id: string; label: string; icon: LucideIcon; tone: PhoneTone; href: string | null; active: (pathname: string) => boolean };
const under = (...paths: string[]) => (pathname: string) => paths.some((path) => pathname === path || pathname.startsWith(`${path}/`) || pathname.startsWith(`${path}?`));
export const personalDock: readonly PersonalApp[] = [
  { id: "home", label: "home", icon: House, tone: "blue", href: "/account/welcome", active: under("/account/welcome", "/account/activity") },
  { id: "discover", label: "discover", icon: Compass, tone: "blue", href: "/discover", active: under("/discover") },
  { id: "connect", label: "connect", icon: MessagesSquare, tone: "teal", href: null, active: () => false },
];
export const personalTools: readonly PersonalApp[] = [
  { id: "bible", label: "bible", icon: BookOpen, tone: "gold", href: "/bible", active: under("/bible") },
  { id: "library", label: "library", icon: Library, tone: "blue", href: "/account/resources", active: under("/account/resources", "/account/downloads", "/account/purchases") },
  { id: "learning", label: "learning", icon: GraduationCap, tone: "blue", href: "/account/learning", active: under("/account/learning") },
  { id: "notes", label: "notes", icon: NotebookPen, tone: "gold", href: "/account/notes", active: under("/account/notes") },
  { id: "saved", label: "saved", icon: Bookmark, tone: "violet", href: "/account/saved", active: under("/account/saved", "/account/bible/saved") },
  { id: "events", label: "events", icon: CalendarCheck, tone: "gold", href: "/account/events", active: under("/account/events") },
  { id: "serving", label: "serving", icon: HandHeart, tone: "rose", href: null, active: () => false },
  { id: "prayer", label: "prayer", icon: HeartHandshake, tone: "violet", href: null, active: () => false },
  { id: "churches", label: "churches", icon: Church, tone: "teal", href: null, active: () => false },
  { id: "communities", label: "communities", icon: MessagesSquare, tone: "teal", href: "/account/communities", active: under("/account/communities") },
  { id: "calendar", label: "calendar", icon: CalendarDays, tone: "rose", href: null, active: () => false },
  { id: "settings", label: "settings", icon: Settings, tone: "slate", href: "/account/preferences", active: under("/account/preferences", "/account/profile") },
];
export const toolsPlaceholder = { icon: LayoutGrid };

/** The personal app's pinnable tools (those with a screen today) and Home groups, saved on the person's own profile (`user_profiles.personal_favorites`, 0263). */
export const personalAppIds = ["bible", "library", "learning", "notes", "saved", "events", "serving", "prayer", "churches", "communities", "calendar", "settings"] as const;
export type PersonalAppId = typeof personalAppIds[number];
export const personalGroupIds = ["favorites", "continueLearning", "myCommunities", "upcomingEvents", "recentlySaved"] as const;
export type PersonalGroupId = typeof personalGroupIds[number];
/** What a person pins before choosing: the reference's first tools that have a screen. */
export const defaultPersonalFavorites: readonly PersonalAppId[] = ["bible", "learning", "notes", "events"];
