import { discoverOrder } from "./discover-taxonomy";
import type { NavItem, PhoneCreateGroup, PhoneNavigation, PhoneTab } from "./navigation";

export type CompactScope = { mode: "personal"; userId: string } | { mode: "ministry"; userId: string; tenantId: string };

// Ordered registry IDs only. The caller supplies already filtered pages, including signed-out return URLs.
const ministry = {
  home: ["homeOverview", "homeActivity"],
  inbox: ["mail", "inbox", "churchRequests"],
  people: ["people", "companies", "pipelines", "volunteers", "volunteersTeams", "volunteersRequests",
    "volunteersAvailability", "services", "ministers", "imports", "newsletterAudience", "connectLinks", "responses", "followUp", "waiting", "referrals"],
  projects: ["campaigns"], tasks: ["tasks"], calendar: ["calendar"],
  finance: ["ledger", "ledgerBudget"],
  giving: ["fundraising", "gifts", "recurringGifts", "pledges", "donors", "givingImport", "receiptSettings", "waysToGive"],
  social: ["socialPublish", "planner", "ads", "autoDm", "content"],
  newsletter: ["newsletterCampaigns", "newsletterSender", "newsletterAutomations"],
  forms: ["crmForms", "signupForms"], communities: ["communities"], courses: ["courses"], readingPlans: ["readingPlans"],
  store: ["products", "storeDashboard", "storeAccess"], events: ["events", "livestream"],
  docs: ["documents"], files: ["files"],
  website: ["websiteHub", "publishPages", "linkInBio", "churchProfile", "articles", "discover"],
  reports: ["crmReports", "socialDashboard", "socialAnalytics", "newsletterDashboard", "newsletterAnalytics", "storeAnalytics"],
  booking: ["bookings"], browser: ["browser"],
};
const personal = {
  home: ["dashboard", "activity"],
  // Discover's own order, the one its chips use.
  discover: ["all", ...discoverOrder.map((id) => (id === "events" ? "event" : id))],
  // Connect is the person's chats (/account/connect), a screen outside the free navigation: `personalApps` (phone-apps.ts) adds it to the dock while community
  // chat is open. Its key stays third so the dock's anchors are Home, Discover, Connect.
  connect: [],
  bible: ["read", "bookmarks", "plans"], library: ["resources"],
  learning: ["learning"], notes: ["notes"], events: ["upcoming", "going", "past"],
  // My communities: the person's joined communities (/account/communities), a grid tool.
  communities: ["yours"],
};

export type CompactId = keyof typeof ministry | keyof typeof personal | "more";
export type CompactGroup = { id: CompactId; pages: NavItem[]; target: NavItem };
export type CompactPreferences = { last?: CompactId; favorites?: CompactId[] };
export type CompactOverlay = "closed" | "apps" | "edit" | "create";

export function nextOverlay(current: CompactOverlay, action: "apps" | "edit" | "create" | "dismiss"): CompactOverlay {
  if (action === "dismiss") return "closed";
  if (action === "apps") return current === "apps" || current === "edit" ? "closed" : "apps";
  if (action === "edit") return current === "apps" ? "edit" : current === "edit" ? "apps" : current;
  return "create";
}

export function compactKey(scope: CompactScope) {
  return "harvest.phone.compact.v1." + JSON.stringify([scope.mode, scope.userId, scope.mode === "ministry" ? scope.tenantId : null]);
}

export function readPreferences(raw: string | null, groups: readonly CompactGroup[]): CompactPreferences {
  if (!raw) return {};
  try {
    const data = JSON.parse(raw);
    const allowed = (id: unknown): id is CompactId => groups.some(group => group.id === id);
    const favorites: unknown = data?.favorites;
    return {
      last: allowed(data?.last) ? data.last : undefined,
      favorites: Array.isArray(favorites) ? Array.from(new Set(favorites.filter(allowed))) : undefined,
    };
  } catch { return {}; }
}

const priority: Partial<Record<CompactId, string[]>> = {
  people: ["person", "organization", "pipeline"], projects: ["campaign", "task"], tasks: ["task"],
  finance: ["gift", "expense"], giving: ["gift", "fundraiser"], calendar: ["event"], events: ["event"],
  docs: ["document"], files: ["upload"], social: ["socialPost", "adCampaign", "autoDm"],
  website: ["linkInBio", "article"], newsletter: ["newsletter", "automation"],
  courses: ["course"], readingPlans: ["course"], store: ["digitalProduct"], forms: ["form"], communities: ["community"],
  reports: ["document"], booking: ["event"], browser: ["linkInBio"],
  bible: ["note", "bookmark"], notes: ["note"], inbox: ["message"], connect: ["message"],
};

/** The row each personal screen suggests first in the + sheet (navigation reference, `create()`): the open tool or dock destination. */
export const personalSuggestedHere: Partial<Record<string, readonly string[]>> = {
  connect: ["newMessage"],
  calendar: ["personalReminder"],
  notes: ["personalNote"],
};

/** Keys in the ministry dock/grid map (for tests and coverage checks). */
export const ministryCompactIds = Object.keys(ministry) as CompactId[];

/** Whether a compact app id has an explicit create-priority entry. */
export function hasCreatePriority(id: CompactId): boolean {
  return Object.prototype.hasOwnProperty.call(priority, id);
}

/** The create kinds the open app suggests first (the Create sheet highlights them at the top): the same list `contextualCreate` orders by. */
export function suggestedCreateKinds(active?: CompactId): ReadonlySet<string> {
  return new Set(active ? priority[active] ?? [] : []);
}

/** Stable partition. Never invent actions or modify the resolver's arrays, links or group IDs. */
export function contextualCreate(groups: readonly PhoneCreateGroup[], active?: CompactId) {
  const preferred = (id: string) => Number(active ? priority[active]?.includes(id) ?? false : false);
  return groups.filter(group => group.items.length).map(group => ({
    ...group, items: [...group.items].sort((a, b) => preferred(b.id) - preferred(a.id)),
  })).sort((a, b) => preferred(b.items[0].id) - preferred(a.items[0].id));
}

type Input = { mode: "ministry"; nav: PhoneNavigation }
  | { mode: "personal"; nav: PhoneNavigation; search: readonly PhoneTab[] };

export function resolveCompactPhone(input: Input, raw: string | null = null) {
  // Free search is the built-only projection. Free nav.tabs can also include unavailable placeholders.
  const tabs = input.mode === "personal" ? input.search : input.nav.tabs;
  // Home's "Discover" under Communities is Discover's own Communities row: in a menu it read as a second "All".
  const items = tabs.flatMap(tab => tab.sections.flatMap(section => section.items)).filter(item => item.id !== "discoverCommunities");
  const map = input.mode === "personal" ? personal : ministry;
  const groups: CompactGroup[] = [];
  const used = new Set<NavItem>();
  function add(id: CompactId, pages: NavItem[]) {
    if (!pages.length) return;
    pages.forEach(page => used.add(page));
    groups.push({ id, pages, target: pages.find(page => page.active) ?? pages[0] });
  }
  for (const [id, ids] of Object.entries(map) as [CompactId, string[]][]) {
    add(id, ids.flatMap(key => items.filter(item => item.id === key && !used.has(item))));
  }
  // Retain future eligible pages in the picker until the coverage test requires explicit placement.
  add("more", items.filter(item => !used.has(item)));
  const anchors = Object.keys(map).slice(0, 3);
  const fixed = groups.filter(group => anchors.includes(group.id));
  const tools = groups.filter(group => !anchors.includes(group.id));
  const active = groups.find(group => group.target.active)?.id;
  const prefs = readPreferences(raw, groups);
  const current = tools.find(group => group.id === active);
  const selected = current ?? tools.find(group => group.id === prefs.last)
    ?? (input.mode === "personal" ? tools.find(group => group.id === "bible") : undefined);
  const defaults = input.mode === "personal" ? ["bible", "learning", "notes"] : ["people", "projects", "finance", "social"];
  const favorites = (prefs.favorites ?? defaults).flatMap(id => groups.filter(group => group.id === id));
  const eligible = input.nav.createHere ?? (input.nav.landing && input.nav.tab?.id === "home");
  const create = input.nav.dock && eligible ? contextualCreate(input.nav.create, active) : [];
  const nextRaw = JSON.stringify({ last: selected?.id, favorites: prefs.favorites });
  return { nextRaw, fixed, tools, active, selected, favorites, create, dock: input.nav.dock, current };
}
