import {
  BibleIcon, CalendarIcon, ChurchesIcon, CommunitiesIcon, ConnectIcon, CoursesIcon, DiscoverIcon, DocsIcon, EventsIcon, ExpenseIcon, FilesIcon, FinanceIcon, FollowUpIcon, FormsIcon,
  ActivityIcon, BellIcon, GivingIcon, GridIcon, HomeIcon, InboxMark, InviteIcon, LearningIcon, LibraryIcon, NewsletterIcon, NotesIcon, OrganizationIcon, PeopleIcon, PersonAddIcon, PipelineIcon, PrayerIcon, ProjectsIcon, QrIcon, ReadingPlansIcon, ReminderIcon,
  ReportsIcon, SavedIcon, FinancesTileIcon, FormsTileIcon, ProductsTileIcon, SocialTileIcon, WorkspaceTileIcon, ServingIcon, SettingsIcon, SocialIcon, StoreIcon, TaskAddIcon, TasksIcon, WebsiteIcon, type AppIcon,
} from "./phone-icons";
import type { CompactGroup } from "./compact-phone-navigation";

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
export type PhoneApp = { id: string; /** Key under ComponentsAppShell.phoneApps. */ label: string; icon: AppIcon; tone: PhoneTone; href: string | null; active: boolean; /** The Home favorites store accepts this id. */ pinnable: boolean; /** Shown only as the dock's open tool, with no tile in the grid. */ offGrid?: true };
/**
 * How each group of the compact navigation model (`resolveCompactPhone`, src/lib/compact-phone-navigation.ts, the ONE page map: which registry pages sit in
 * which group, filtered by the viewer's role, area, audience and modules) is drawn: icon and tile colour. Nothing here decides which pages exist.
 */
const presentation: Record<string, { icon: AppIcon; tone: PhoneTone }> = {
  // One app-colour map for the grid, the Create sheet and Search (founder, 20 Dec 2026): each app its own hue, no two neighbours alike.
  home: { icon: HomeIcon, tone: "blue" }, inbox: { icon: InboxMark, tone: "teal" }, people: { icon: PeopleIcon, tone: "blue" },
  projects: { icon: ProjectsIcon, tone: "gold" }, tasks: { icon: TasksIcon, tone: "violet" }, calendar: { icon: CalendarIcon, tone: "orange" },
  finance: { icon: FinanceIcon, tone: "green" }, giving: { icon: GivingIcon, tone: "rose" }, social: { icon: SocialIcon, tone: "fuchsia" },
  newsletter: { icon: NewsletterIcon, tone: "sky" }, forms: { icon: FormsIcon, tone: "indigo" }, communities: { icon: CommunitiesIcon, tone: "lime" },
  courses: { icon: CoursesIcon, tone: "sky" }, readingPlans: { icon: ReadingPlansIcon, tone: "gold" }, store: { icon: StoreIcon, tone: "orange" }, events: { icon: EventsIcon, tone: "gold" },
  docs: { icon: DocsIcon, tone: "blue" }, files: { icon: FilesIcon, tone: "slate" }, website: { icon: WebsiteIcon, tone: "teal" }, reports: { icon: ReportsIcon, tone: "violet" },
  discover: { icon: DiscoverIcon, tone: "blue" }, connect: { icon: ConnectIcon, tone: "teal" }, bible: { icon: BibleIcon, tone: "gold" },
  library: { icon: LibraryIcon, tone: "indigo" }, learning: { icon: LearningIcon, tone: "sky" }, notes: { icon: NotesIcon, tone: "lime" },
  booking: { icon: CalendarIcon, tone: "rose" }, browser: { icon: DiscoverIcon, tone: "blue" },
  more: { icon: GridIcon, tone: "slate" },
};
const personalExtraPresentation: Record<string, { icon: AppIcon; tone: PhoneTone }> = {
  activity: { icon: ActivityIcon, tone: "orange" }, saved: { icon: SavedIcon, tone: "violet" }, reminder: { icon: BellIcon, tone: "violet" }, serving: { icon: ServingIcon, tone: "rose" }, prayer: { icon: PrayerIcon, tone: "fuchsia" }, churches: { icon: ChurchesIcon, tone: "teal" },
  settings: { icon: SettingsIcon, tone: "slate" },
};
/** The icon and tile tone of an app id (the grid's and the Home's one drawing; an unknown id is drawn as More). */
export function phoneAppPresentation(id: string): { icon: AppIcon; tone: PhoneTone } {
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
export type PersonalAppGates = { connect: boolean; churches: boolean; saved: boolean; communities: boolean; /** Notes, Calendar and Serving. */ tools: boolean };
export const closedPersonalApps: PersonalAppGates = { connect: false, churches: false, saved: false, communities: false, tools: false };
/** The personal tools behind the `tools` gate. */
const personalTools = ["notes", "calendar", "serving"];
const extra = (id: string, href: string | null, active: boolean, pinnable: boolean): PhoneApp => ({ id, label: id, ...phoneAppPresentation(id), href, active, pinnable });
/**
 * The personal grid's tools that are not pages of the free navigation: the real screens outside it (Saved, Churches, Calendar). Serving has no tile: it lives in the home church (founder, 22 Dec 2026); while its screen is open the dock still shows it, selected.
 * Nothing is invented: each has a real route, and a gated screen is left out while its gate is closed.
 */
export function personalExtraApps(pathname: string, gates: PersonalAppGates = closedPersonalApps): PhoneApp[] {
  return [
    gates.saved && extra("saved", "/account/saved", under(pathname, "/account/saved", "/account/bible/saved"), true),
    gates.churches && extra("churches", "/account/churches", under(pathname, "/account/churches") || under(pathname, "/account/ministers"), true),
    gates.tools && extra("calendar", "/account/calendar", under(pathname, "/account/calendar"), true),
    gates.tools && under(pathname, "/account/serving") && { ...extra("serving", "/account/serving", true, false), offGrid: true as const },
  ].filter((app): app is PhoneApp => app !== false);
}

/** `serving` and `settings` stay known ids so pins saved before they lost their tile are still accepted (and simply not drawn).
 * The personal app's pinnable tools (those with a screen today) and Home groups, saved on the person's own profile (`user_profiles.personal_favorites`, 0263). */
export const personalAppIds = ["bible", "library", "learning", "notes", "saved", "events", "serving", "prayer", "churches", "communities", "calendar", "settings"] as const;
export type PersonalAppId = typeof personalAppIds[number];
export const personalGroupIds = ["favorites", "continueLearning", "myCommunities", "upcomingEvents", "recentlySaved"] as const;
export type PersonalGroupId = typeof personalGroupIds[number];
/** What a person pins before choosing: the reference's first tools that have a screen. */
export const defaultPersonalFavorites: readonly PersonalAppId[] = ["bible", "library", "notes"];
/** Saved pins as they are drawn now: a pin of the folded-in Learning tile is the Library tile, once. `learning` stays a known id so it is still accepted. */
export const shownFavorites = (ids: readonly string[]) => [...new Set(ids.map((id) => (id === "learning" ? "library" : id)))];

/**
 * The personal dock and grid (navigation reference: Home, Discover, Connect and the grid of Bible, Library, Learning, Notes, Saved, Events, Prayer,
 * Churches, Communities, Calendar, Settings), drawn from the compact model's groups plus the screens outside it. Connect opens the person's chats and My
 * communities their joined communities; each shows only while its gate is open. The grid keeps the reference's order (`personalAppIds`).
 */
export function personalApps(model: { fixed: readonly CompactGroup[]; tools: readonly CompactGroup[] }, pathname: string, gates: PersonalAppGates = closedPersonalApps): { fixed: PhoneApp[]; apps: PhoneApp[] } {
  const fixed = appsFromGroups(model.fixed, personalAppIds);
  if (gates.connect) fixed.push({ id: "connect", label: "connect", ...presentation.connect, href: "/account/connect", active: under(pathname, "/account/connect") || under(pathname, "/account/communities"), pinnable: false });
  // One Library tile for courses and resources (founder): the Learning tile is folded into it; /account/library opens the courses when there are any.
  const tools = appsFromGroups(model.tools, personalAppIds).filter((app) => app.id !== "learning" && (app.id !== "communities" || gates.communities) && (gates.tools || !personalTools.includes(app.id)))
    .map((app) => (app.id === "library" ? { ...app, href: "/account/library", active: under(pathname, "/account/library", "/account/learning", "/account/resources") } : app))
    // With Connect open, /account/communities lights Connect, not a second place.
    .map((app) => app.id === "communities" && gates.connect ? { ...app, active: false } : app)
  const order = (id: string) => { const index = (personalAppIds as readonly string[]).indexOf(id); return index < 0 ? personalAppIds.length : index; };
  return { fixed, apps: [...tools, ...personalExtraApps(pathname, gates)].sort((a, b) => order(a.id) - order(b.id)) };
}

/**
 * The ministry drawer's twelve tiles in the founder's order (30 Dec 2026; "Public" replaced "Website"): the one place that says which tools stand behind
 * a tile, in what order they are listed and what the tile looks like. A tile is a way in, never a tool: Home favorites, search and the dock keep the
 * tools themselves. `pin` is the stored favorite a tile's Edit switch sets (`ministryAppIds`), in the order it is looked for.
 */
export const ministryDrawerTiles = [
  { id: "workspace", tools: ["projects", "tasks", "calendar"], pin: ["projects", "tasks", "calendar"], icon: WorkspaceTileIcon },
  { id: "finances", tools: ["finance", "giving"], pin: ["finance", "giving"], icon: FinancesTileIcon },
  { id: "social", tools: ["social"], pin: ["social"], icon: SocialTileIcon },
  { id: "newsletter", tools: ["newsletter"], pin: ["newsletter"], icon: NewsletterIcon },
  { id: "forms", tools: ["forms"], pin: ["forms"], icon: FormsTileIcon },
  { id: "products", tools: ["store", "courses", "communities", "readingPlans", "booking"], pin: ["store", "courses", "communities"], icon: ProductsTileIcon },
  { id: "events", tools: ["events"], pin: ["events"], icon: CalendarIcon },
  { id: "docs", tools: ["docs"], pin: ["docs"], icon: DocsIcon },
  { id: "files", tools: ["files"], pin: ["files"], icon: FilesIcon },
  { id: "public", tools: ["website"], pin: ["website"], icon: WebsiteIcon },
  { id: "reports", tools: ["reports"], pin: ["reports"], icon: ReportsIcon },
  { id: "browser", tools: ["browser"], pin: [], icon: DiscoverIcon },
] as const;
export type DrawerTileId = typeof ministryDrawerTiles[number]["id"];
/** The ids a person's own order stores (home_layouts.app_order, 0450); the database check lists the same, and a unit test keeps them equal. */
export const drawerTileIds = ministryDrawerTiles.map((tile) => tile.id) as [DrawerTileId, ...DrawerTileId[]];
/**
 * The tiles in the person's order. A tile their order does not name (one added later, or switched on again) goes to its default place, after the tile
 * that precedes it by default; an id no longer known is left out. `null` is the founder's order.
 */
export function drawerOrder(saved: readonly string[] | null): DrawerTileId[] {
  const order = [...new Set(saved ?? [])].filter((id): id is DrawerTileId => (drawerTileIds as readonly string[]).includes(id));
  drawerTileIds.forEach((id, index) => {
    if (order.includes(id)) return;
    const before = drawerTileIds.slice(0, index).reverse().find((earlier) => order.includes(earlier));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id);
  });
  return order;
}
/** The new saved order after `id` takes the place of `over`. Tiles this person does not see keep their places among the others. */
export function movedTile(saved: readonly string[] | null, id: string, over: string): DrawerTileId[] {
  const order = drawerOrder(saved), from = order.indexOf(id as DrawerTileId), to = order.indexOf(over as DrawerTileId);
  if (from < 0 || to < 0 || from === to) return order;
  order.splice(to, 0, ...order.splice(from, 1));
  return order;
}
export type DrawerTile = { id: DrawerTileId; icon: AppIcon; href: string; active: boolean; /** The favorite Edit switches; null when none of its tools can be a favorite. */ pin: string | null; tools: string[] };
/** The drawer for the tools this person can open: a tile with none of them is left out; a tile opens the tool on screen, else its first. */
export function drawerTiles(apps: readonly Pick<PhoneApp, "id" | "href" | "active" | "pinnable">[]): DrawerTile[] {
  return ministryDrawerTiles.flatMap((tile) => {
    const own = tile.tools.flatMap((id) => apps.filter((app) => app.id === id && app.href !== null));
    if (!own.length) return [];
    const pin = (tile.pin as readonly string[]).find((id) => own.some((app) => app.id === id && app.pinnable)) ?? null;
    return [{ id: tile.id, icon: tile.icon, href: (own.find((app) => app.active) ?? own[0]).href!, active: own.some((app) => app.active), pin, tools: own.map((app) => app.id) }];
  });
}
/** The tools listed beside the open one in the header's picker: its whole tile (Workspace: Projects, Tasks, Calendar). */
export function tileTools(tool: string | null | undefined): readonly string[] {
  return tileOf(tool)?.tools ?? (tool ? [tool] : []);
}
/** The tile a tool stands behind. */
export const tileOf = (tool: string | null | undefined) => ministryDrawerTiles.find((tile) => (tile.tools as readonly string[]).includes(tool ?? ""));

/** The app whose tile colour a create kind wears in the Create sheet (the compact model's group it belongs to). */
export const createKindApp: Record<string, string> = {
  task: "tasks", personalNote: "notes", newMessage: "inbox", personalReminder: "tasks", gift: "finance", note: "docs", message: "inbox", followUp: "tasks", reminder: "tasks", invite: "people", qr: "forms", document: "docs", upload: "files", event: "calendar", campaign: "projects", person: "people", organization: "people", pipeline: "people", form: "forms",
  fundraiser: "giving", expense: "finance", socialPost: "social", adCampaign: "social", autoDm: "social", newsletter: "newsletter", automation: "newsletter",
  article: "website", linkInBio: "website", course: "courses", digitalProduct: "store", community: "communities",
};
/** The app whose tile colour a search result wears. */
export const recordKindApp: Record<string, string> = { person: "people", organization: "people", task: "tasks", doc: "docs", file: "files", project: "projects", event: "events", deal: "people", form: "forms" };

/**
 * The Create sheet's first ten rows, in the navigation reference's order, with the reference's icon each; every row's tile colour is its app's (`createKindApp` into the one app-colour map above). `label` names the sheet's own wording where it differs from the sidebar menu (Project is the campaign kind; Expense stands alone).
 */
export const phoneCreateRows: Record<string, { icon: AppIcon; label?: string }> = {
  person: { icon: PersonAddIcon }, task: { icon: TaskAddIcon }, gift: { icon: FinanceIcon }, expense: { icon: ExpenseIcon, label: "createExpenseOnly" }, note: { icon: NotesIcon },
  message: { icon: InboxMark }, followUp: { icon: FollowUpIcon }, reminder: { icon: ReminderIcon }, personalNote: { icon: NotesIcon }, newMessage: { icon: InboxMark }, personalReminder: { icon: ReminderIcon }, invite: { icon: InviteIcon }, qr: { icon: QrIcon }, campaign: { icon: ProjectsIcon, label: "createProject" }, event: { icon: CalendarIcon }, fundraiser: { icon: GivingIcon },
  document: { icon: DocsIcon }, upload: { icon: FilesIcon }, organization: { icon: OrganizationIcon }, pipeline: { icon: PipelineIcon }, form: { icon: FormsIcon },
};
/** The sheet's order: the reference's rows first, then the real actions it does not show; anything else follows in the menu's own order. */
export const phoneCreateOrder = ["personalNote", "newMessage", "person", "task", "gift", "expense", "note", "message", "followUp", "reminder", "personalReminder", "invite", "qr", "campaign", "event", "fundraiser", "document", "upload", "organization", "pipeline", "form"] as const;
