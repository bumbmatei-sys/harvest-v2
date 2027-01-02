import { describe, expect, it } from "vitest";
import { filterPhoneSearch, navEntries, navModes, phoneDockRow, resolveModeNavigation, resolvePhoneNavigation, resolveSidebarTop, type NavFeature } from "../../src/lib/navigation";
import { destinationDefs, discoverShortcutEntryId, entryOnScreen, profileMenuEntryIds, resolveUnifiedNavigation, resolveUnifiedPhoneNavigation, sectionPageIds, unifiedPlacement, type NavScreen } from "../../src/lib/unified-navigation";
import { parseLastSections, withVisited, readLastSections, writeLastSections } from "../../src/lib/unified-nav-memory";
import { unifiedNavEnabled } from "../../src/server/unified-nav";
import messages from "../../messages/en.json";

const tenantId = "00000000-0000-4000-8000-000000000001";
const root = `/workspaces/${tenantId}`;
const allFeatures: NavFeature[] = ["communities", "catalog", "events", "social", "office", "newsletter", "newsletterAutomations", "docs", "linkInBio", "blog", "discover", "giving", "fundraising", "churchReferrals"];
const featureSets: readonly (readonly NavFeature[])[] = [allFeatures, [], ["communities", "catalog", "events"], ["social", "newsletter", "linkInBio", "blog", "discover"], ["office", "docs", "fundraising", "giving"]];
const roles = ["owner", "admin", "member", "viewer", undefined, "collaborator;crm=manage", "collaborator;crm=view;tasks=view", "collaborator;social=manage;newsletter=manage;website=manage",
  "collaborator;campaigns=manage;volunteers=manage;connect=manage", "collaborator;catalog=manage;communities=manage;giving=manage;office=manage;tasks=manage"] as const;
const screens: NavScreen[] = ["desktop", "phone"];

const newIds = (role: string | undefined, features: readonly NavFeature[], screen: NavScreen) => {
  const nav = resolveUnifiedNavigation({ tenantId, role, pathname: root, features, screen });
  return [...nav.destinations.flatMap((destination) => destination.sections.flatMap((section) => section.pages.map((page) => page.id))), ...(nav.discover ? [nav.discover.id] : [])];
};
/** What the earlier menus listed: the desktop sidebar (every mode's groups and the top rows) or the phone menu's tabs. */
const oldIds = (role: string | undefined, features: readonly NavFeature[], screen: NavScreen) => screen === "phone"
  ? resolvePhoneNavigation({ tenantId, role, pathname: root, features }).tabs.flatMap((tab) => tab.sections.flatMap((section) => section.items.map((item) => item.id)))
  : [...resolveSidebarTop({ tenantId, role, pathname: root, features })?.items.map((item) => item.id) ?? [],
    ...navModes.flatMap((mode) => resolveModeNavigation({ tenantId, role, pathname: root, features, mode }).groups.flatMap((group) => group.items.map((item) => item.id)))];

describe("unified navigation: the five destinations", () => {
  it("names the founder's destinations and sections, in order", () => {
    const label = (key: string) => (messages.ComponentsAppShell as unknown as Record<string, string>)[key];
    expect(destinationDefs.map((destination) => label(destination.label))).toEqual(["Home", "Connect", "Inbox", "Publish", "Manage"]);
    const names = (id: string, screen: NavScreen) => destinationDefs.find((destination) => destination.id === id)!.sections.filter((section) => !section.screen || section.screen === screen).map((section) => label(section.label));
    expect(names("home", "phone")).toEqual(["Today", "Calendar", "Activity"]);
    expect(names("home", "desktop")).toEqual(["Today", "My tasks", "Calendar", "Activity"]);
    expect(names("connect", "phone")).toEqual(["People", "Projects", "Services", "Communities", "Connections"]);
    expect(names("inbox", "phone")).toEqual(["All", "Email", "Social", "Team", "Requests"]);
    expect(names("publish", "phone")).toEqual(["Content", "Calendar", "Public", "Analytics"]);
    expect(names("manage", "phone")).toEqual(["Finance", "Products", "Files", "Automations"]);
    expect(names("manage", "desktop")).toEqual(["Finance", "Products", "Files", "Browser", "Automations", "Reports"]);
  });
  it("has no AI destination: the assistant stays global", () => {
    expect(destinationDefs.map((destination) => destination.id)).toEqual(["home", "connect", "inbox", "publish", "manage"]);
    expect(navEntries.some((entry) => entry.id === "assistant" && entry.status !== "planned")).toBe(false);
  });
  it("labels every destination and section from the shell messages", () => {
    const shell = messages.ComponentsAppShell as unknown as Record<string, string>;
    for (const destination of destinationDefs) {
      expect(shell[destination.label], destination.id).toBeTruthy();
      for (const section of destination.sections) expect(shell[section.label], `${destination.id}/${section.id}`).toBeTruthy();
    }
  });
  it("keeps section ids unique inside a destination and never lists a missing or doubled page", () => {
    const known = new Set(navEntries.map((entry) => entry.id));
    for (const screen of screens) {
      const seen = new Map<string, string>();
      for (const destination of destinationDefs) {
        expect(new Set(destination.sections.map((section) => section.id)).size, destination.id).toBe(destination.sections.length);
        for (const section of destination.sections) for (const id of sectionPageIds(section, screen)) {
          expect(known.has(id), `${destination.id}/${section.id}: ${id} is not a registry entry`).toBe(true);
          expect(seen.get(id), `${id} is listed twice on ${screen}`).toBeUndefined();
          seen.set(id, `${destination.id}/${section.id}`);
        }
      }
    }
  });
  it.each(screens)("never repeats a page name inside one section on the %s (the title dropdown would show two of the same)", (screen) => {
    const shell = messages.ComponentsAppShell as unknown as Record<string, string>;
    for (const role of roles) for (const features of featureSets) {
      const nav = resolveUnifiedNavigation({ tenantId, role, pathname: root, features, screen });
      for (const destination of nav.destinations) for (const section of destination.sections) {
        const names = section.pages.map((page) => shell[page.label]);
        expect(new Set(names).size, `${role ?? "no role"} ${destination.id}/${section.id}: ${names.join(", ")}`).toBe(names.length);
      }
    }
  });
  it("reserves Inbox All and Team without a page: they are never rendered", () => {
    for (const id of ["all", "team"]) expect(destinationDefs.find((destination) => destination.id === "inbox")!.sections.find((section) => section.id === id)).toMatchObject({ planned: true, pages: [] });
    for (const screen of screens) {
      const inbox = resolveUnifiedNavigation({ tenantId, role: "owner", pathname: root, features: allFeatures, screen }).destinations.find((destination) => destination.id === "inbox");
      expect(inbox?.sections.map((section) => section.id)).toEqual(["email", "social"]);
    }
  });
});

describe("unified navigation: coverage (a page reachable in the old menu has a place in the new one)", () => {
  it.each(screens)("places every live registry entry the %s listed, except Settings (profile menu) and the pinned Discover shortcut", (screen) => {
    const unplaced = navEntries.filter((entry) => entry.status !== "planned" && entryOnScreen(entry, screen) && !profileMenuEntryIds.includes(entry.id) && !(screen === "desktop" && entry.id === discoverShortcutEntryId) && unifiedPlacement(entry.id, screen) === null).map((entry) => entry.id);
    expect(unplaced).toEqual([]);
  });
  it("keeps the Settings entries out of the destinations and in the profile menu", () => {
    for (const id of profileMenuEntryIds) {
      const entry = navEntries.find((candidate) => candidate.id === id);
      expect(entry?.group, id).toBe("settings");
      for (const screen of screens) expect(unifiedPlacement(id, screen), `${id} on ${screen}`).toBeNull();
    }
  });
  it.each(screens)("never loses a page the earlier %s menu showed, for every role and switch combination", (screen) => {
    for (const role of roles) for (const features of featureSets) {
      const now = new Set(newIds(role, features, screen));
      const lost = oldIds(role, features, screen).filter((id) => !now.has(id));
      expect(lost, `${role ?? "no role"} / ${features.join(",") || "no features"}`).toEqual([]);
    }
  });
  it.each(screens)("shows nothing the earlier %s menu hid (role, area, audience and switch rules are the registry's own)", (screen) => {
    // The Home activity feed was phone-only; the desktop now lists it under Home (founder direction).
    // The phone also lists the Volunteers views (teams, requests, availability) as pages of the Volunteers dropdown.
    // Publish's Content list is new in the unified menu on both screens (founder's U03-06); it shows nothing its sources' own pages would not.
    const added = screen === "desktop" ? ["homeActivity", "content"] : ["volunteersTeams", "volunteersRequests", "volunteersAvailability", "content"];
    for (const role of roles) for (const features of featureSets) {
      const before = new Set(oldIds(role, features, screen));
      const extra = newIds(role, features, screen).filter((id) => !before.has(id) && !added.includes(id));
      expect(extra, `${role ?? "no role"} / ${features.join(",") || "no features"}`).toEqual([]);
    }
  });
});

describe("unified navigation: resolver", () => {
  const nav = (over: Partial<Parameters<typeof resolveUnifiedNavigation>[0]> = {}) => resolveUnifiedNavigation({ tenantId, role: "owner", pathname: `${root}/crm/people`, features: allFeatures, screen: "desktop", ...over });
  it("opens each section on its first visible page and each destination on its first section", () => {
    const result = nav();
    expect(result.destinations.map((destination) => destination.id)).toEqual(["home", "connect", "inbox", "publish", "manage"]);
    expect(result.destinations.find((destination) => destination.id === "home")?.href).toBe(`${root}/home`);
    expect(result.destinations.find((destination) => destination.id === "connect")?.href).toBe(`${root}/crm/people`);
    expect(result.destinations.find((destination) => destination.id === "manage")?.href).toBe(`${root}/giving/fundraising`);
  });
  it("marks the destination and section that own the open page", () => {
    const result = nav({ pathname: `${root}/crm/companies` });
    expect(result.destination?.id).toBe("connect");
    expect(result.section?.id).toBe("people");
    expect(nav({ pathname: `${root}/giving/ledger` }).section?.id).toBe("finance");
    expect(nav({ pathname: `${root}/crm/people/00000000-0000-4000-8000-000000000009` }).section?.id).toBe("people");
  });
  it("offers the title dropdown only on a section's own list page and only with more than one page", () => {
    expect(nav({ pathname: `${root}/crm/people` }).tabs.map((tab) => tab.id)).toEqual(["people", "companies", "pipelines", "volunteers", "imports", "newsletterAudience"]);
    expect(nav({ pathname: `${root}/crm/companies` }).tabs.length).toBeGreaterThan(1);
    expect(nav({ pathname: `${root}/crm/people/00000000-0000-4000-8000-000000000009` }).tabs).toEqual([]);
    expect(nav({ pathname: `${root}/home` }).tabs).toEqual([]);
  });
  it("opens a destination on the section the person used last, when it is still theirs to see", () => {
    expect(nav({ last: { connect: "connections" } }).destinations.find((destination) => destination.id === "connect")?.href).toBe(`${root}/connect/links`);
    expect(nav({ last: { connect: "no-such-section" } }).destinations.find((destination) => destination.id === "connect")?.href).toBe(`${root}/crm/people`);
    // A collaborator with only a Social grant has no Connections: the remembered section is not theirs, so the destination is not offered it.
    const social = nav({ role: "collaborator;social=view", last: { connect: "connections" } });
    expect(social.destinations.find((destination) => destination.id === "connect")).toBeUndefined();
    // A CRM-only collaborator keeps People and has no Connections page except through CRM forms; the remembered Connections falls back when it is gone.
    const crmOnly = nav({ role: "collaborator;crm=view", features: [], last: { connect: "communities" } });
    expect(crmOnly.destinations.find((destination) => destination.id === "connect")?.href).toBe(`${root}/crm/people`);
  });
  it("lists My tasks and Reports on the desktop only, and keeps Tasks and CRM reports reachable on the phone", () => {
    const desktop = nav(), phone = nav({ screen: "phone" });
    const sections = (result: ReturnType<typeof nav>, id: string) => result.destinations.find((destination) => destination.id === id)?.sections.map((section) => section.id);
    expect(sections(desktop, "home")).toContain("myTasks");
    expect(sections(phone, "home")).not.toContain("myTasks");
    expect(sections(desktop, "manage")).toContain("reports");
    expect(sections(phone, "manage")).not.toContain("reports");
    expect(newIds("owner", allFeatures, "phone")).toEqual(expect.arrayContaining(["tasks", "crmReports"]));
  });
  it("pins Discover on the desktop and lists it as a Publish page on the phone", () => {
    expect(nav().discover?.href).toBe(`${root}/discover`);
    expect(nav({ screen: "phone" }).discover).toBeNull();
    expect(unifiedPlacement("discover", "phone")).toEqual({ destination: "publish", section: "content" });
  });
  it("opens Inbox on a page that takes the sidebar over only when it has no other", () => {
    const email = nav().destinations.find((destination) => destination.id === "inbox")!.sections.find((section) => section.id === "email")!;
    expect(email.href).toBe(`${root}/mail`);
  });
  it("leaves a destination out when none of its sections is visible", () => {
    const result = nav({ role: "viewer", features: [] });
    expect(result.destinations.map((destination) => destination.id)).not.toContain("inbox");
    expect(result.destinations.map((destination) => destination.id)).not.toContain("publish");
  });
  it("lists the same pages on the phone as the earlier phone menu, with Dashboards first in their section", () => {
    const analytics = resolveUnifiedNavigation({ tenantId, role: "owner", pathname: root, features: allFeatures, screen: "phone" }).destinations.find((destination) => destination.id === "publish")!.sections.find((section) => section.id === "analytics")!;
    expect(analytics.pages.map((page) => page.id)).toEqual(["socialDashboard", "newsletterDashboard", "socialAnalytics", "newsletterAnalytics"]);
  });
});

describe("unified navigation: remembered section", () => {
  it("parses only known destinations and plain section ids", () => {
    expect(parseLastSections('{"connect":"people","publish":"calendar","bogus":"x","manage":"../../etc"}')).toEqual({ connect: "people", publish: "calendar" });
    expect(parseLastSections("not json")).toEqual({});
    expect(parseLastSections("[1]")).toEqual({});
    expect(parseLastSections(null)).toEqual({});
  });
  it("remembers the open section and returns the same object when nothing changed", () => {
    const result = resolveUnifiedNavigation({ tenantId, role: "owner", pathname: `${root}/connect/links`, features: allFeatures, screen: "desktop" });
    const first = withVisited({}, result);
    expect(first).toEqual({ connect: "connections" });
    expect(withVisited(first, result)).toBe(first);
    const none = resolveUnifiedNavigation({ tenantId, role: "owner", pathname: "/profile", features: allFeatures, screen: "desktop" });
    expect(withVisited(first, none)).toBe(first);
  });
  it("round-trips through storage, per ministry, and survives blocked storage", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
    writeLastSections("a", { connect: "projects" }, storage);
    expect(parseLastSections(readLastSections("a", storage))).toEqual({ connect: "projects" });
    expect(parseLastSections(readLastSections("b", storage))).toEqual({});
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(() => writeLastSections("c", { home: "calendar" }, blocked)).not.toThrow();
    expect(parseLastSections(readLastSections("c", blocked))).toEqual({ home: "calendar" });
  });
});

describe("unified navigation switch", () => {
  it("is on locally and on staging, off on the production Worker and in a production build until enabled", () => {
    expect(unifiedNavEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(unifiedNavEnabled({ NODE_ENV: "test", HARVEST_ENV: "test" })).toBe(true);
    expect(unifiedNavEnabled({ NODE_ENV: "production", HARVEST_ENV: "staging" })).toBe(true);
    expect(unifiedNavEnabled({ NODE_ENV: "production", HARVEST_ENV: "production" })).toBe(false);
    expect(unifiedNavEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(unifiedNavEnabled({ NODE_ENV: "production", VERCEL_ENV: "production", HARVEST_ENV: "staging" })).toBe(false);
  });
  it("turns on in production only with the founder's explicit setting, and the emergency value turns it off everywhere", () => {
    expect(unifiedNavEnabled({ NODE_ENV: "production", HARVEST_ENV: "production", HARVEST_UNIFIED_NAV: "enabled" })).toBe(true);
    expect(unifiedNavEnabled({ NODE_ENV: "production", HARVEST_ENV: "production", HARVEST_UNIFIED_NAV: "yes" })).toBe(false);
    expect(unifiedNavEnabled({ NODE_ENV: "development", HARVEST_UNIFIED_NAV: "disabled" })).toBe(false);
    expect(unifiedNavEnabled({ NODE_ENV: "production", HARVEST_ENV: "staging", HARVEST_UNIFIED_NAV: "disabled" })).toBe(false);
  });
});

describe("unified phone shell (bottom bar and top row, no page pill row)", () => {
  const phone = (role: string | undefined = "owner", pathname = `${root}/crm/people`, features: readonly NavFeature[] = allFeatures, last = {}) => resolveUnifiedPhoneNavigation({ tenantId, role, pathname, features, last });
  const label = (key: string) => (messages.ComponentsAppShell as unknown as Record<string, string>)[key];
  it("draws the five destinations as the bottom bar and the open destination's sections as the top row", () => {
    const nav = phone();
    expect(nav.tabs.map((tab) => label(tab.label))).toEqual(["Home", "Connect", "Inbox", "Publish", "Manage"]);
    expect(nav.tab?.id).toBe("connect");
    expect(nav.tab?.sections.map((section) => label(section.label))).toEqual(["People", "Projects", "Services", "Communities", "Connections"]);
    expect(nav.section?.id).toBe("people");
    expect(phone("owner", `${root}/home`).tab?.sections.map((section) => label(section.label))).toEqual(["Today", "Calendar", "Activity"]);
    expect(phone("owner", `${root}/giving/ledger`).tab?.sections.map((section) => label(section.label))).toEqual(["Finance", "Products", "Files", "Automations"]);
  });
  it("has no page pill row: the dock keeps the round + (and the assistant) on every main screen", () => {
    const nav = phone("owner", `${root}/crm/people`);
    expect(nav.pagePills).toBe(false);
    expect(nav.section!.items.length).toBeGreaterThan(1);
    expect(phoneDockRow(nav).pills).toBeNull();
    expect(phoneDockRow(nav).create).toBe(true); // founder prototype 18 Dec 2026: the floating + sits on every main screen
    const home = phone("owner", `${root}/home`);
    expect(home.landing).toBe(true);
    expect(phoneDockRow(home).create).toBe(true);
    // The earlier phone menu still draws its pills (the switch is off): same section, same pages.
    expect(phoneDockRow(resolvePhoneNavigation({ tenantId, role: "owner", pathname: `${root}/crm/people`, features: allFeatures })).pills).not.toBeNull();
  });
  it("opens a destination on the section last used there, and a tab on its section's landing page", () => {
    expect(phone("owner", `${root}/home`, allFeatures, { connect: "connections" }).tabs.find((tab) => tab.id === "connect")?.href).toBe(`${root}/connect/links`);
    expect(phone("owner", `${root}/home`).tabs.find((tab) => tab.id === "manage")?.sections.map((section) => section.href)[0]).toBe(`${root}/giving/fundraising`);
  });
  it("shows the dock on a section's own list pages only, Email and Social included", () => {
    expect(phone("owner", `${root}/crm/people`).dock).toBe(true);
    expect(phone("owner", `${root}/crm/people/00000000-0000-4000-8000-000000000009`).dock).toBe(false);
    expect(phone("owner", `${root}/mail`).dock).toBe(true);
    expect(phone("owner", `${root}/social/inbox`).dock).toBe(true);
    expect(phone("owner", `${root}/profile-nothing`).tab).toBeNull();
  });
  it("keeps every page searchable from the phone header (the search sheet reads the same tabs)", () => {
    const nav = phone();
    const found = filterPhoneSearch(nav.tabs, "organizations", label as never).flatMap((group) => group.items.map((item) => item.id));
    expect(found).toEqual(["companies"]);
    expect(filterPhoneSearch(nav.tabs, "", label as never).flatMap((group) => group.items.map((item) => item.id))).toEqual(nav.tabs.flatMap((tab) => tab.sections.flatMap((section) => section.items.map((item) => item.id))));
  });
  it("leads the + sheet with the open destination's group", () => {
    expect(phone("owner", `${root}/crm/people`).create[0]?.id).toBe("people");
    expect(phone("owner", `${root}/giving/ledger`).create[0]?.id).toBe("store");
    expect(phone("owner", `${root}/home`).create[0]?.id).toBe("office");
    expect(phone("viewer", `${root}/home`).create).toEqual([]);
  });
});

describe("Store screens on the desktop", () => {
  it("mark Manage and Products, though their entries are the phone's", () => {
    for (const path of [`${root}/store`, `${root}/store/access`, `${root}/store/analytics`]) {
      const nav = resolveUnifiedNavigation({ tenantId, role: "owner", pathname: path, features: allFeatures, screen: "desktop" });
      expect([nav.destination?.id, nav.section?.id], path).toEqual(["manage", "products"]);
    }
  });
});

describe("a switched-off tool opened by its own address", () => {
  const tenantId = "t", at = (pathname: string) => resolveUnifiedPhoneNavigation({ tenantId, role: "owner", pathname: `/workspaces/t${pathname}`, features: ["organizationsOff", "pipelinesOff"] });
  const listed = (nav: ReturnType<typeof at>) => nav.tabs.flatMap((tab) => tab.sections.flatMap((section) => section.items.map((entry) => entry.id)));
  it("keeps the phone's list layout and bottom bar on that page", () => {
    for (const [path, id] of [["/crm/companies", "companies"], ["/crm/pipelines", "pipelines"]] as const) {
      const nav = at(path);
      expect(nav.dock, path).toBe(true);
      expect(nav.tab?.sections.length, path).toBeGreaterThan(0);
      expect(listed(nav), path).toContain(id);
    }
  });
  it("stays out of the menu everywhere else, each by its own switch", () => {
    expect(listed(at("/crm/people"))).not.toContain("companies");
    expect(listed(at("/crm/people"))).not.toContain("pipelines");
    expect(listed(at("/crm/companies"))).not.toContain("pipelines");
  });
});
