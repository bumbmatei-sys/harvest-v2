import { AlarmClock, BookOpen, Bookmark, Calendar, CalendarCheck, CalendarDays, ChartColumn, Church, ClipboardCheck, Clock, Cloud, DollarSign, FileText, FolderKanban, Globe, GraduationCap, HandHeart, Heart, HeartHandshake, Inbox, LayoutGrid, Library, ListChecks, Mail, MessageSquare, MessagesSquare, NotebookPen, QrCode, Search, Send, Settings, ShoppingBag, TextCursorInput, UserPlus, UsersRound, createLucideIcon, type LucideIcon } from "lucide-react";
import type { CompactGroup } from "./compact-phone-navigation";

/** The dock's Home mark, the path of the founder's navigation reference (a house with a smile). */
const HomeMark = createLucideIcon("HomeMark", [["path", { d: "M3 10l9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", key: "house" }], ["path", { d: "M8 15q4 4 8 0", key: "smile" }]]);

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


/** The tile colours of the grid, favorites and lists (theme tokens `--hv-tile-*`, theme-registry.ts). */
export type PhoneTone = "blue" | "violet" | "rose" | "teal" | "orange" | "gold" | "slate" | "green" | "fuchsia" | "sky" | "lime" | "indigo";
/** One dock destination or grid app. A null `href` is a tool without a screen yet: shown disabled ("coming soon"), never invented. */
export type PhoneApp = { id: string; /** Key under ComponentsAppShell.phoneApps. */ label: string; icon: LucideIcon; tone: PhoneTone; href: string | null; active: boolean; /** The Home favorites store accepts this id. */ pinnable: boolean };
/**
 * How each group of the compact navigation model (`resolveCompactPhone`, src/lib/compact-phone-navigation.ts, the ONE page map: which registry pages sit in
 * which group, filtered by the viewer's role, area, audience and modules) is drawn: icon and tile colour. Nothing here decides which pages exist.
 */
const presentation: Record<string, { icon: LucideIcon; tone: PhoneTone }> = {
  // One app-colour map for the grid, the Create sheet and Search (founder, 20 Dec 2026): each app its own hue, no two neighbours alike.
  home: { icon: HomeMark, tone: "blue" }, inbox: { icon: Inbox, tone: "teal" }, people: { icon: UsersRound, tone: "blue" },
  projects: { icon: FolderKanban, tone: "gold" }, tasks: { icon: ListChecks, tone: "violet" }, calendar: { icon: Calendar, tone: "orange" },
  finance: { icon: ChartColumn, tone: "green" }, giving: { icon: Heart, tone: "rose" }, social: { icon: Send, tone: "fuchsia" },
  newsletter: { icon: Mail, tone: "sky" }, forms: { icon: TextCursorInput, tone: "indigo" }, communities: { icon: MessagesSquare, tone: "lime" },
  courses: { icon: BookOpen, tone: "sky" }, store: { icon: ShoppingBag, tone: "orange" }, events: { icon: CalendarCheck, tone: "gold" },
  docs: { icon: FileText, tone: "blue" }, files: { icon: Cloud, tone: "slate" }, website: { icon: Globe, tone: "teal" }, reports: { icon: ChartColumn, tone: "violet" },
  discover: { icon: Search, tone: "blue" }, connect: { icon: MessageSquare, tone: "teal" }, bible: { icon: BookOpen, tone: "gold" },
  library: { icon: Library, tone: "indigo" }, learning: { icon: GraduationCap, tone: "sky" }, notes: { icon: NotebookPen, tone: "lime" },
  more: { icon: LayoutGrid, tone: "slate" },
};
const personalExtraPresentation: Record<string, { icon: LucideIcon; tone: PhoneTone }> = {
  saved: { icon: Bookmark, tone: "violet" }, serving: { icon: HandHeart, tone: "rose" }, prayer: { icon: HeartHandshake, tone: "fuchsia" }, churches: { icon: Church, tone: "teal" },
  calendar: { icon: CalendarDays, tone: "rose" }, settings: { icon: Settings, tone: "slate" },
};
/** The icon and tile tone of an app id (the grid's and the Home's one drawing; an unknown id is drawn as More). */
export function phoneAppPresentation(id: string): { icon: LucideIcon; tone: PhoneTone } {
  return presentation[id] ?? personalExtraPresentation[id] ?? presentation.more;
}
/** The dock's fixed destinations or the grid's tools from the model's groups (each opens the group's current or first page). */
export function appsFromGroups(groups: readonly CompactGroup[], pinnable: readonly string[]): PhoneApp[] {
  return groups.map((group) => ({ id: group.id, label: group.id, ...(presentation[group.id] ?? presentation.more), href: group.target.href, active: group.target.active, pinnable: pinnable.includes(group.id) }));
}

const under = (pathname: string, ...paths: string[]) => paths.some((path) => pathname === path || pathname.startsWith(`${path}/`) || pathname.startsWith(`${path}?`));
/**
 * Which gated personal screens this deployment opens, read by the page on the server from each screen's own guard (`personalAppGates`,
 * src/components/phone-nav/personal-app-gates.ts): Connect (community chat), Churches (the church directory), Saved (Discover) and My communities
 * (Communities). A closed gate hides the tile or dock button, so nobody is sent to a page that answers "not found". Missing gates count as closed.
 */
export type PersonalAppGates = { connect: boolean; churches: boolean; saved: boolean; communities: boolean };
export const closedPersonalApps: PersonalAppGates = { connect: false, churches: false, saved: false, communities: false };
const extra = (id: string, href: string | null, active: boolean, pinnable: boolean): PhoneApp => ({ id, label: id, ...personalExtraPresentation[id], href, active, pinnable });
/**
 * The personal grid's tools that are not pages of the free navigation: the real screens outside it (Saved, Prayer, Churches, Calendar, Settings) and Serving,
 * which has no screen yet and is shown disabled. Nothing is invented: each has a real route or none, and a gated screen is left out while its gate is closed.
 */
export function personalExtraApps(pathname: string, gates: PersonalAppGates = closedPersonalApps): PhoneApp[] {
  return [
    gates.saved && extra("saved", "/account/saved", under(pathname, "/account/saved", "/account/bible/saved"), true),
    extra("serving", null, false, false),
    extra("prayer", "/account/prayer", under(pathname, "/account/prayer"), true),
    gates.churches && extra("churches", "/account/churches", under(pathname, "/account/churches"), true),
    extra("calendar", "/account/calendar", under(pathname, "/account/calendar"), true),
    extra("settings", "/account/preferences", under(pathname, "/account/preferences", "/account/profile"), true),
  ].filter((app): app is PhoneApp => app !== false);
}

/** The personal app's pinnable tools (those with a screen today) and Home groups, saved on the person's own profile (`user_profiles.personal_favorites`, 0263). */
export const personalAppIds = ["bible", "library", "learning", "notes", "saved", "events", "serving", "prayer", "churches", "communities", "calendar", "settings"] as const;
export type PersonalAppId = typeof personalAppIds[number];
export const personalGroupIds = ["favorites", "continueLearning", "myCommunities", "upcomingEvents", "recentlySaved"] as const;
export type PersonalGroupId = typeof personalGroupIds[number];
/** What a person pins before choosing: the reference's first tools that have a screen. */
export const defaultPersonalFavorites: readonly PersonalAppId[] = ["bible", "learning", "notes", "events"];

/**
 * The personal dock and grid (navigation reference: Home, Discover, Connect and the grid of Bible, Library, Learning, Notes, Saved, Events, Serving, Prayer,
 * Churches, Communities, Calendar, Settings), drawn from the compact model's groups plus the screens outside it. Connect opens the person's chats and My
 * communities their joined communities; each shows only while its gate is open. The grid keeps the reference's order (`personalAppIds`).
 */
export function personalApps(model: { fixed: readonly CompactGroup[]; tools: readonly CompactGroup[] }, pathname: string, gates: PersonalAppGates = closedPersonalApps): { fixed: PhoneApp[]; apps: PhoneApp[] } {
  const fixed = appsFromGroups(model.fixed, personalAppIds);
  if (gates.connect) fixed.push({ id: "connect", label: "connect", ...presentation.connect, href: "/account/connect", active: under(pathname, "/account/connect"), pinnable: false });
  const tools = appsFromGroups(model.tools, personalAppIds).filter((app) => app.id !== "communities" || gates.communities)
    .map((app) => (app.id === "communities" ? { ...app, label: "myCommunities" } : app));
  const order = (id: string) => { const index = (personalAppIds as readonly string[]).indexOf(id); return index < 0 ? personalAppIds.length : index; };
  return { fixed, apps: [...tools, ...personalExtraApps(pathname, gates)].sort((a, b) => order(a.id) - order(b.id)) };
}

/** The app whose tile colour a create kind wears in the Create sheet (the compact model's group it belongs to). */
export const createKindApp: Record<string, string> = {
  task: "tasks", gift: "finance", note: "docs", message: "inbox", followUp: "tasks", reminder: "tasks", invite: "people", qr: "forms", document: "docs", upload: "files", event: "calendar", campaign: "projects", person: "people", organization: "people", pipeline: "people", form: "forms",
  fundraiser: "giving", expense: "finance", socialPost: "social", adCampaign: "social", autoDm: "social", newsletter: "newsletter", automation: "newsletter",
  article: "website", linkInBio: "website", course: "courses", digitalProduct: "store", community: "communities",
};
/** The app whose tile colour a search result wears. */
export const recordKindApp: Record<string, string> = { person: "people", organization: "people", task: "tasks", doc: "docs", file: "files" };

/**
 * The Create sheet's first ten rows, in the navigation reference's order, with the reference's icon each; every row's tile colour is its app's (`createKindApp` into the one app-colour map above). `label` names the sheet's own wording where it differs from the sidebar menu (Project is the campaign kind; Expense stands alone).
 */
export const phoneCreateRows: Record<string, { icon: LucideIcon; label?: string }> = {
  person: { icon: UsersRound }, task: { icon: ClipboardCheck }, gift: { icon: ChartColumn }, expense: { icon: DollarSign, label: "createExpenseOnly" }, note: { icon: NotebookPen },
  message: { icon: Inbox }, followUp: { icon: Clock }, reminder: { icon: AlarmClock }, invite: { icon: UserPlus }, qr: { icon: QrCode }, campaign: { icon: FolderKanban, label: "createProject" }, event: { icon: Calendar }, fundraiser: { icon: Heart },
};
/** The sheet's order: the reference's rows first, then the real actions it does not show; anything else follows in the menu's own order. */
export const phoneCreateOrder = ["person", "task", "gift", "expense", "note", "message", "followUp", "reminder", "invite", "qr", "campaign", "event", "fundraiser", "document", "upload", "organization", "pipeline", "form"] as const;
