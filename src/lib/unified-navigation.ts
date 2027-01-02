import { House, Inbox, LayoutGrid, Megaphone, UsersRound, type LucideIcon } from "lucide-react";
import type { Audience } from "./audience";
import { navEntries, resolvePhoneCreate, resolvePhoneOnlyCreate, visibleTo, type NavEntry, type NavFeature, type NavItem, type NavLabelKey, type PhoneNavigation, type PhoneTab, type PhoneTabId } from "./navigation";

/**
 * Unified navigation (founder direction, PRs #586 and #587, 17 Dec 2026): five destinations, the same on phone and desktop. This file is only
 * the grouping layer over the existing registry (`navEntries`): it names which page lives in which section, and the resolver below applies the
 * registry's own rules (permission, area grant, audience, feature switch, planned) so nothing becomes visible that the old menus hid. Routes do
 * not move: a menu change, not a route change. The old resolvers stay for the switch's off position.
 */
export type DestinationId = "home" | "connect" | "inbox" | "publish" | "manage";
export type NavScreen = "desktop" | "phone";
/**
 * A page of a section: a registry entry id, or one that only one screen lists (the desktop's My tasks and Reports; the phone-only pages). `label` names the
 * page in the title dropdown when the entry's own label would repeat inside the section (the Social and Newsletter dashboards and analytics).
 */
export type PageRef = string | { id: string; screen?: NavScreen; label?: NavLabelKey };
export type SectionDef = {
  id: string; label: NavLabelKey;
  /** In order. A section opens on its first visible page; the others are the page title's dropdown (never a third persistent bar). */
  pages: readonly PageRef[];
  /** Path prefixes that mark this section too, for screens that have no entry on this screen size. */
  also?: readonly string[];
  /** Only this screen lists the section (desktop's My tasks and Reports). */
  screen?: NavScreen;
  /** The filter the section opens its page with ("?assignee=me" for My tasks). */
  query?: string;
  /** Named by the founder's target but with no page yet (Inbox All and Team). Never rendered or linked; the module that builds the page removes this. */
  planned?: true;
  /** The page where the section's tools start: the page menu draws a divider before it (People: Imports, Audience and Reports come after the main views). */
  toolsFrom?: string;
};
export type DestinationDef = { id: DestinationId; label: NavLabelKey; icon: LucideIcon; sections: readonly SectionDef[] };

export const destinationDefs: readonly DestinationDef[] = [
  { id: "home", label: "phoneHome", icon: House, sections: [
    { id: "today", label: "navToday", pages: ["homeOverview"] },
    { id: "myTasks", label: "navMyTasks", screen: "desktop", query: "?assignee=me", pages: ["tasks"] },
    { id: "calendar", label: "calendar", pages: ["calendar", "events", "bookings"] },
    { id: "activity", label: "phoneActivity", pages: ["homeActivity"] },
  ] },
  { id: "connect", label: "connect", icon: UsersRound, sections: [
    { id: "people", label: "people", toolsFrom: "imports", pages: ["people", "companies", "pipelines", { id: "volunteers", screen: "phone", label: "volunteersRota" }, { id: "volunteers", screen: "desktop" }, "volunteersTeams", "volunteersRequests", "volunteersAvailability", "ministers", "imports", "newsletterAudience", { id: "crmReports", screen: "phone" }] },
    // Campaigns live in Projects. Tasks is the desktop's My tasks; the phone keeps it here, beside the projects it serves.
    { id: "projects", label: "navProjects", pages: ["campaigns", { id: "tasks", screen: "phone" }] },
    { id: "services", label: "services", pages: ["services"] },
    { id: "communities", label: "communities", pages: ["communities", "livestream"] },
    { id: "connections", label: "navConnections", pages: ["connectLinks", "responses", "crmForms", "signupForms", "followUp", "waiting", "referrals"] },
  ] },
  { id: "inbox", label: "inbox", icon: Inbox, sections: [
    { id: "all", label: "navAll", planned: true, pages: [] },
    { id: "email", label: "navEmail", pages: ["mail"] },
    { id: "social", label: "phoneSocial", pages: ["inbox"] },
    { id: "team", label: "navTeam", planned: true, pages: [] },
    { id: "requests", label: "navRequests", pages: ["churchRequests"] },
  ] },
  { id: "publish", label: "phonePublish", icon: Megaphone, sections: [
    // Ads and Discover stay reachable here as contextual publishing tools (desktop's Discover is also the pinned shortcut).
    { id: "content", label: "navContent", pages: ["content", { id: "socialPublish", screen: "phone" }, "newsletterCampaigns", "articles", "ads", "newsletterSender", { id: "discover", screen: "phone" }] },
    { id: "calendar", label: "calendar", pages: ["planner"] },
    { id: "pages", label: "navPublic", // The list of pages opens first (the Website screen on phones, the Ministry page where "Your page" is off); Your page is an editor that takes the sidebar over, reached from the page title's dropdown (the header stays).
    pages: [{ id: "websiteHub", screen: "phone" }, "publishPages", "churchProfile", "linkInBio"] },
    { id: "analytics", label: "phoneAnalytics", pages: [{ id: "socialDashboard", screen: "phone", label: "navSocialDashboard" }, { id: "newsletterDashboard", screen: "phone", label: "navNewsletterDashboard" },
      { id: "socialAnalytics", label: "navSocialAnalytics" }, { id: "newsletterAnalytics", label: "navNewsletterAnalytics" }] },
  ] },
  { id: "manage", label: "navManage", icon: LayoutGrid, sections: [
    { id: "finance", label: "navFinance", toolsFrom: "givingImport", pages: ["fundraising", "ledger", "ledgerBudget", "gifts", "recurringGifts", "pledges", "donors", "givingImport", "receiptSettings", "waysToGive"] },
    // The Store screens are phone entries; on the desktop they still belong to Products.
    { id: "products", label: "products", toolsFrom: "storeAccess", also: ["/store"], pages: [{ id: "storeDashboard", screen: "phone" }, "courses", "readingPlans", "products", { id: "storeAccess", screen: "phone" }, { id: "storeAnalytics", screen: "phone" }] },
    { id: "files", label: "navFiles", pages: ["files", "documents", { id: "browser", screen: "phone" }] },
    // The desktop sidebar lists Browser as its own row (the phone reaches it from the Files title).
    { id: "browser", label: "browser", screen: "desktop", pages: ["browser"] },
    { id: "automations", label: "navAutomations", pages: ["autoDm", "newsletterAutomations"] },
    { id: "reports", label: "reports", screen: "desktop", pages: ["crmReports"] },
  ] },
];

/**
 * Registry entries that are deliberately not in the five destinations: Settings and its sub-pages stay in the profile menu (founder: "Settings, the
 * profile and the ministry switcher stay in the profile menu"), and Discover's desktop browse page is the pinned shortcut under Create.
 */
export const profileMenuEntryIds: readonly string[] = ["socialAccounts", "crmFields", "pipelineSettings", "appearance", "ministrySettings"];
export const discoverShortcutEntryId = "discoverBrowse";

const refId = (ref: PageRef) => typeof ref === "string" ? ref : ref.id;
const refOn = (ref: PageRef, screen: NavScreen) => typeof ref === "string" || ref.screen === undefined || ref.screen === screen;
const refLabel = (section: SectionDef, id: string, screen: NavScreen) => section.pages.map((ref) => typeof ref === "string" ? null : ref).find((ref) => ref?.id === id && refOn(ref, screen))?.label;
/** Whether the registry lists this entry on the screen at all (phone-only entries and desktop-only entries). */
export const entryOnScreen = (entry: NavEntry, screen: NavScreen) => screen === "phone" ? entry.screen !== "desktop" : !entry.phoneOnly && entry.screen !== "phone";
/** Section pages for one screen, as entry ids in order. */
export const sectionPageIds = (section: SectionDef, screen: NavScreen): string[] => section.planned || (section.screen && section.screen !== screen) ? [] : section.pages.filter((ref) => refOn(ref, screen)).map(refId);
/** Where an entry lives on a screen, or null when no section lists it there. */
export function unifiedPlacement(entryId: string, screen: NavScreen): { destination: DestinationId; section: string } | null {
  for (const destination of destinationDefs) for (const section of destination.sections) if (sectionPageIds(section, screen).includes(entryId)) return { destination: destination.id, section: section.id };
  return null;
}

export type UnifiedSection = { id: string; label: NavLabelKey; /** The section's first page that keeps the shell (Mail and Inbox take the sidebar over). */ href: string; active: boolean; pages: NavItem[] };
export type UnifiedDestination = { id: DestinationId; label: NavLabelKey; icon: LucideIcon; /** The remembered section's page, else the first section's. */ href: string; active: boolean; sections: UnifiedSection[] };
export type UnifiedNavigation = {
  destinations: UnifiedDestination[]; destination: UnifiedDestination | null; section: UnifiedSection | null;
  /** The desktop's pinned Discover row (not a destination). */
  discover: NavItem | null;
  /** The open section's pages as the page title's dropdown: only on one of the section's own list pages and only when there is more than one. */
  tabs: NavItem[];
};
type Viewer = { tenantId: string; role?: string; audience?: Audience | null; features?: readonly NavFeature[] };
export type UnifiedViewer = Viewer & { pathname: string; screen: NavScreen; /** The last section opened in each destination (per ministry and person). */ last?: Partial<Record<DestinationId, string>> };
const item = (entry: NavEntry, { tenantId, audience, pathname }: { tenantId: string; audience?: Audience | null; pathname: string }): NavItem => ({
  id: entry.id, label: (audience && entry.audienceLabels?.[audience]) || entry.label, icon: entry.icon, href: `/workspaces/${tenantId}${entry.path}`, active: entry.match(pathname),
});

/**
 * A tool a ministry switched off still opens by its own address. While a phone is on such a page the tool counts as on, so the page keeps the list
 * layout and the bottom bar; everywhere else it stays out of the menu.
 */
const onItsPage = (features: readonly NavFeature[], pathname: string, entries: readonly NavEntry[]) =>
  features.filter((feature) => !entries.some((entry) => entry.offWhen === feature && entry.match(pathname)));

/**
 * The menu for one viewer on one screen. A section with no page this viewer may see is left out, and so is a destination with no section: nobody is
 * shown a dead link, and the server still enforces access on every route.
 */
export function resolveUnifiedNavigation({ tenantId, role, audience, pathname, features: given = [], screen, last = {} }: UnifiedViewer, entries: readonly NavEntry[] = navEntries): UnifiedNavigation {
  const features = screen === "phone" ? onItsPage(given, pathname, entries) : given;
  const visible = new Map(entries.filter((entry) => entryOnScreen(entry, screen) && visibleTo(entry, role, audience, features)).map((entry) => [entry.id, entry]));
  const destinations = destinationDefs.map((def): UnifiedDestination | null => {
    const sections = def.sections.map((sectionDef): UnifiedSection | null => {
      const live = sectionPageIds(sectionDef, screen).flatMap((id) => visible.get(id) ?? []);
      if (!live.length) return null;
      const pages = live.map((entry) => ({ ...item(entry, { tenantId, audience, pathname }), ...(refLabel(sectionDef, entry.id, screen) ? { label: refLabel(sectionDef, entry.id, screen)! } : {}) }));
      // A section opens on its first page that keeps the shell: Mail and the social Inbox take the whole sidebar over.
      const landing = live.findIndex((entry) => !entry.exitTo);
      // The desktop lists no phone-only page of the Store (they are chips on its pages), but their section stays the open one there.
      const chip = screen === "desktop" && sectionDef.id === "products" && sectionPageIds(sectionDef, "phone").some((id) => entries.some((entry) => entry.id === id && visibleTo(entry, role, audience, features) && entry.match(pathname)));
      const under = sectionDef.also?.some((path) => pathname === `/workspaces/${tenantId}${path}` || pathname.startsWith(`/workspaces/${tenantId}${path}/`)) ?? false;
      return { id: sectionDef.id, label: sectionDef.label, href: `${pages[Math.max(landing, 0)].href}${sectionDef.query ?? ""}`, active: under || chip || pages.some((page) => page.active), pages };
    }).filter((section): section is UnifiedSection => section !== null);
    if (!sections.length) return null;
    const remembered = sections.find((section) => section.id === last[def.id]);
    return { id: def.id, label: def.label, icon: def.icon, href: (remembered ?? sections[0]).href, active: sections.some((section) => section.active), sections };
  }).filter((destination): destination is UnifiedDestination => destination !== null);
  const destination = destinations.find((candidate) => candidate.active) ?? null;
  const section = destination?.sections.find((candidate) => candidate.active) ?? null;
  const discoverEntry = screen === "desktop" ? visible.get(discoverShortcutEntryId) : undefined;
  const onList = section !== null && section.pages.some((page) => page.href === pathname);
  return { destinations, destination, section, discover: discoverEntry ? item(discoverEntry, { tenantId, audience, pathname }) : null, tabs: section && onList && section.pages.length > 1 ? section.pages : [] };
}

/**
 * The create menu groups the + sheet puts first for each destination (the groups are keyed by the earlier tab ids): Connect leads with People, Publish with Publish,
 * Manage with Store; Home and Inbox keep Home's (Office) group.
 */
const createTab: Record<DestinationId, PhoneTabId> = { home: "home", connect: "people", inbox: "home", publish: "publish", manage: "store" };

/**
 * The phone shell's navigation for the unified menu: the five destinations as the bottom bar, the open destination's sections as the top row, in the shape the
 * existing phone pieces already draw (the bottom bar and its hold menu, the section pills and their swipe, the search sheet, the + sheet), so those keep their
 * behaviour. There is no page pill row: `pagePills: false`, and a section's other pages are the page title's dropdown (`resolveUnifiedNavigation().tabs`).
 */
export function resolveUnifiedPhoneNavigation(viewer: Omit<UnifiedViewer, "screen">, entries: readonly NavEntry[] = navEntries): PhoneNavigation {
  const { tenantId, role, audience, pathname } = viewer, features = onItsPage(viewer.features ?? [], pathname, entries);
  const nav = resolveUnifiedNavigation({ ...viewer, screen: "phone" }, entries);
  const visible = entries.filter((entry) => entryOnScreen(entry, "phone") && visibleTo(entry, role, audience, features));
  const tabs: PhoneTab[] = nav.destinations.map((destination) => ({
    id: destination.id, label: destination.label, icon: destination.icon, href: destination.href, active: destination.active,
    // The hold menu's icon for a section is its landing page's own icon.
    sections: destination.sections.map((section) => ({ id: section.id, label: section.label, icon: visible.find((entry) => entry.id === section.pages.find((page) => page.href === section.href)?.id)?.icon,
      items: section.pages, href: section.href, active: section.active, toolsFrom: destinationDefs.find((def) => def.id === destination.id)?.sections.find((def) => def.id === section.id)?.toolsFrom })),
  }));
  const tab = tabs.find((candidate) => candidate.active) ?? null;
  const section = tab?.sections.find((candidate) => candidate.active) ?? null;
  const bare = pathname.split("?")[0]; // a Volunteers view is told apart by ?tab=, but it is the same screen
  const current = visible.find((entry) => `/workspaces/${tenantId}${entry.path.split("?")[0]}` === bare);
  const create = resolvePhoneCreate({ tenantId, role, visible, tab: tab ? createTab[tab.id as DestinationId] : null });
  // Lists that are not a menu destination for this ministry (Requests before the church is listed, the browse page) keep the bar too.
  const list = bare === `/workspaces/${tenantId}/requests` || bare === `/workspaces/${tenantId}/discover`;
  // The dock (bottom bar and + button) shows on a section's own list pages, as before; Inbox's Email and Social keep it even though they take the desktop sidebar over.
  const createExtra = resolvePhoneOnlyCreate({ tenantId, role, visible });
  return { tabs, tab, section, create, createExtra, pagePills: false, createHere: true, dock: list || (current !== undefined && (!current.exitTo || current.id === "inbox" || current.id === "mail") && tab !== null),
    landing: section !== null && pathname === section.href };
}
