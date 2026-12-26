import { describe, expect, it } from "vitest";
import { canCreate, filterPhoneCreate, filterPhoneSearch, navEntries, navModes, sectionLabel, phoneCreateKinds, phoneTabs, resolveModeNavigation, resolvePhoneNavigation, phoneSectionPage, type NavFeature, type NavLabelKey, type PhoneCreateGroup } from "../../src/lib/navigation";
import messages from "../../messages/en.json";
import { phoneMenuEnabled } from "../../src/server/phone-menu";
import { can } from "../../src/lib/permissions";

const tenantId = "00000000-0000-4000-8000-000000000001";
const root = `/workspaces/${tenantId}`;
const features: NavFeature[] = ["communities", "catalog", "events", "social", "ads", "office", "newsletter", "newsletterAutomations", "docs", "linkInBio", "blog", "discover", "giving", "fundraising"];
const phone = (role: string | undefined, pathname = `${root}/crm/people`, on: readonly NavFeature[] = features) => resolvePhoneNavigation({ tenantId, role, pathname, features: on });
const ids = (role: string | undefined, on?: readonly NavFeature[]) => phone(role, undefined, on).tabs.flatMap((tab) => tab.sections.flatMap((section) => section.items.map((item) => item.id))).sort();

describe("phone menu (Harvest Mobile M1)", () => {
  it("groups the sidebar's own entries into the prototype's bottom tabs, leaving out tabs with nothing to show", () => {
    expect(phoneTabs.map((tab) => tab.id)).toEqual(["home", "people", "assistant", "publish", "store"]);
    // The assistant entry is still planned, so its tab is hidden.
    expect(phone("owner").tabs.map((tab) => tab.id)).toEqual(["home", "people", "publish", "store"]);
  });
  it.each(["owner", "admin", "member", "viewer", undefined])("shows %s exactly what the per-mode sidebars show, minus Settings, plus the phone-only pages and the Home overview", (role) => {
    const sidebar = navModes.flatMap((mode) => resolveModeNavigation({ tenantId, role, pathname: root, features, mode, keepTop: true }).groups.flatMap((group) => group.items.map((item) => item.id)));
    // M8: Your access is every member's own; Analytics follows catalog:manage (the read itself admits owners and admins only).
    const phoneOnly = [...(role === "owner" || role === "admin" ? ["socialPublish", "socialDashboard", "newsletterDashboard"] : []), "storeAccess", ...(role !== undefined && can(role, "catalog:manage") ? ["storeAnalytics", "storeDashboard"] : [])];
    expect(ids(role)).toEqual([...sidebar, ...phoneOnly, "homeOverview", "homeActivity"].sort());
  });
  it("marks a section's home page (founder, 4 Dec 2026): the pill names any other page, and the + belongs to the home pages", () => {
    const home = phone("owner", `${root}/home`);
    expect(home.landing).toBe(true);
    expect(phoneSectionPage(home.section!)).toBeNull();
    const office = phone("owner", `${root}/crm/tasks`);
    expect(office.tab?.id).toBe("home");
    expect(office.section?.id).toBe("office");
    expect(office.landing).toBe(office.section!.href === `${root}/crm/tasks`);
    const landingPage = phone("owner", office.section!.href);
    expect(landingPage.landing).toBe(true);
    const activity = phone("owner", `${root}/home/activity`);
    expect(activity.landing).toBe(false);
    expect(phoneSectionPage(activity.section!)?.id).toBe("homeActivity");
    // A record page is no section home page.
    expect(phone("owner", `${root}/crm/people/00000000-0000-4000-8000-000000000009`).landing).toBe(false);
  });
  it("orders the Social pills: Dashboard first (founder, 11 Dec 2026), then Publish, Scheduled, Analytics, Inbox, Auto DM, Ads, Discover", () => {
    const shellLabels = messages.ComponentsAppShell as unknown as Record<string, string>;
    const social = phone("owner", `${root}/social/publish`);
    expect(social.section?.items.map((item) => item.id)).toEqual(["socialDashboard", "socialPublish", "planner", "socialAnalytics", "inbox", "autoDm", "ads", "discover"]);
    expect(social.section?.items.map((item) => shellLabels[item.label])).toEqual(["Dashboard", "Publish", "Scheduled", "Analytics", "Inbox", "Auto-DM", "Ads", "Discover"]);
    expect(social.section?.items.find((item) => item.active)?.id).toBe("socialPublish");
    expect(social.dock).toBe(true);
    expect(phone("owner", `${root}/social/planner`).section?.items.find((item) => item.active)?.id).toBe("planner");
    // Ads are hidden until after launch: the switches a ministry screen gets carry no "ads", and nothing of it is left.
    const hidden = phone("owner", `${root}/social/publish`, features.filter((feature) => feature !== "ads"));
    expect(hidden.section?.items.map((item) => item.id)).not.toContain("ads");
  });
  it("puts every section's Dashboard pill first (founder, 11 Dec 2026)", () => {
    for (const tab of phone("owner").tabs) for (const section of tab.sections) {
      const at = section.items.findIndex((item) => item.label === "phoneDashboard");
      if (at >= 0) expect(at, `${tab.id}/${section.id}`).toBe(0);
    }
    // The open section's landing page is then its Dashboard.
    expect(phone("owner", `${root}/social/publish`).section?.href).toBe(`${root}/social/dashboard`);
  });
  it("hides entries whose feature is off", () => {
    expect(ids("owner", [])).not.toContain("planner");
    expect(phone("owner", undefined, []).tabs.map((tab) => tab.id)).not.toContain("publish");
  });
  it("labels and groups each tab's top pills like the prototype, with Discover a page under Social", () => {
    const shellLabels = messages.ComponentsAppShell as unknown as Record<string, string>;
    const pills = Object.fromEntries(phone("owner").tabs.map((tab) => [tab.id, tab.sections.map((section) => shellLabels[section.label])]));
    expect(pills).toEqual({ home: ["Overview", "Office", "Ministry"], people: ["CRM", "Connect", "Giving"], publish: ["Social", "Newsletter", "Website"], store: ["Selling", "Your access", "Analytics"] });
    const social = phone("owner", `${root}/discover/manage`);
    expect([social.tab?.id, social.section?.id]).toEqual(["publish", "social"]);
    expect(social.section?.items.map((item) => item.id).at(-1)).toBe("discover");
    expect(phone("owner", `${root}/communities`).section?.id).toBe("selling");
    // M22: the seller Dashboard is Selling's first pill and landing page for owners and admins; a member still lands on Courses.
    const selling = phone("owner", `${root}/store`);
    expect(selling.section?.items.map((item) => item.id)).toEqual(["storeDashboard", "courses", "products", "communities"]);
    expect(selling.section?.href).toBe(`${root}/store`);
    expect(selling.landing).toBe(true);
    expect(phone("owner", `${root}/store/access`).section?.id).toBe("access");
    expect(phone("member").tabs.find((tab) => tab.id === "store")?.sections[0].items.map((item) => item.id)).not.toContain("storeDashboard");
    // Harvest Mobile M8: Your access and Analytics are the Store tab's own sections, each one page with the dock; a viewer has no Analytics.
    expect(["access", "analytics"].map((id) => phone("owner", `${root}/store/${id}`)).map((nav) => [nav.tab?.id, nav.section?.id, nav.dock])).toEqual([["store", "access", true], ["store", "analytics", true]]);
    expect(phone("viewer").tabs.find((tab) => tab.id === "store")?.sections.map((section) => section.id)).toEqual(["selling", "access"]);
  });
  it("marks the tab, section and page of the current route", () => {
    const nav = phone("owner", `${root}/crm/companies`);
    expect([nav.tab?.id, nav.section?.id]).toEqual(["people", "crm"]);
    expect(nav.section?.items.filter((item) => item.active).map((item) => item.id)).toEqual(["companies"]);
    expect(nav.tab?.sections.find((section) => section.id === "crm")?.href).toBe(`${root}/crm/people`);
  });
  it("keeps Campaigns as the phone Ministry section's landing page, with the Ministry page last", () => {
    // The Ministry page is there only where "Your page" is off; where it is on, it has taken that entry's place.
    expect(phone("owner", `${root}/campaigns`).tab?.sections.find((section) => section.id === "ministry")?.items.some((item) => item.id === "churchProfile")).toBe(false);
    const ministry = phone("owner", `${root}/campaigns`, features.filter((feature) => feature !== "linkInBio")).tab?.sections.find((section) => section.id === "ministry");
    expect(ministry?.href).toBe(`${root}/campaigns`);
    expect(ministry?.items.at(-1)?.id).toBe("churchProfile");
  });
  it("shows the dock only on a section's own list page, never on detail, create or full-sidebar pages", () => {
    expect(phone("owner", `${root}/crm/people`).dock).toBe(true);
    expect(phone("owner", `${root}/campaigns`).dock).toBe(true);
    expect(phone("owner", `${root}/campaigns/new`).dock).toBe(false);
    expect(phone("owner", `${root}/contacts/00000000-0000-4000-8000-0000000000aa`).dock).toBe(false);
    expect(phone("owner", `${root}/mail`).dock).toBe(true);
    expect(phone("owner", `${root}/social/inbox`).dock).toBe(true);
    expect(phone("owner", `${root}/appearance`).dock).toBe(false);
    expect(phone("owner", root).dock).toBe(false);
  });
});

const shell = messages.ComponentsAppShell as unknown as Record<string, string>;
const label = (key: NavLabelKey) => shell[key];
const kinds = (groups: readonly PhoneCreateGroup[]) => groups.flatMap((group) => group.items.map((item) => item.id));
const create = (role: string | undefined, pathname?: string, on?: readonly NavFeature[]) => phone(role, pathname, on).create;

describe("phone create menu (founder's prototype)", () => {
  it("lists every kind with a real create path, grouped like the prototype, for an owner with every feature on", () => {
    expect(create("owner", root).map((group) => [group.id, group.items.map((item) => item.id)])).toEqual([
      ["office", ["task", "document", "upload"]],
      ["ministry", ["event", "campaign"]],
      ["people", ["person", "organization", "pipeline", "form"]],
      ["giving", ["fundraiser", "expense"]],
      ["publish", ["socialPost", "newsletter", "automation", "article", "linkInBio", "adCampaign", "autoDm"]],
      ["store", ["course", "digitalProduct", "community"]],
    ]);
    // Every label and group heading has copy.
    for (const kind of phoneCreateKinds) expect(label(kind.label), kind.id).toBeTruthy();
    for (const group of create("owner", root)) expect(label(group.label), group.id).toBeTruthy();
  });
  it("links each kind to its create page, or to its list page with a create intent", () => {
    const hrefs = Object.fromEntries(create("owner", root).flatMap((group) => group.items.map((item) => [item.id, item.href])));
    expect(hrefs.socialPost).toBe(`${root}/social/compose`);
    expect(hrefs.form).toBe(`${root}/crm/forms/new`);
    expect(hrefs.course).toBe(`${root}/products/new/course`);
    expect(hrefs.digitalProduct).toBe(`${root}/products/new/download`);
    expect(hrefs.person).toBe(`${root}/crm/people?create=person`);
    expect(hrefs.article).toBe(`${root}/blog?create=article`);
    expect(hrefs.community).toBe(`${root}/communities?create=community`);
  });
  it("puts the current tab's group first, then the rest in prototype order (Home: Office first)", () => {
    const order = (pathname: string) => create("owner", pathname).map((group) => group.id);
    expect(order(`${root}/crm/people`)).toEqual(["people", "office", "ministry", "giving", "publish", "store"]);
    expect(order(`${root}/campaigns`)).toEqual(["office", "ministry", "people", "giving", "publish", "store"]);
    expect(order(`${root}/crm/tasks`)).toEqual(["office", "ministry", "people", "giving", "publish", "store"]);
    expect(order(`${root}/social/planner`)).toEqual(["publish", "office", "ministry", "people", "giving", "store"]);
    expect(order(`${root}/products`)).toEqual(["store", "office", "ministry", "people", "giving", "publish"]);
    // A page outside every tab (the ministry home) keeps the prototype order.
    expect(order(root)).toEqual(["office", "ministry", "people", "giving", "publish", "store"]);
  });
  it("offers kinds from every section, not only the open one (People can create a post, an article and a form)", () => {
    expect(kinds(create("owner", `${root}/crm/people`))).toEqual(expect.arrayContaining(["socialPost", "article", "form", "course"]));
  });
  it("hides a kind whose feature is switched off, and a group left empty", () => {
    const off = create("owner", root, []);
    expect(kinds(off)).toEqual(["task", "upload", "campaign", "person", "organization", "pipeline", "form"]);
    expect(off.map((group) => group.id)).toEqual(["office", "ministry", "people"]);
    expect(kinds(create("owner", root, features.filter((feature) => feature !== "blog")))).not.toContain("article");
  });
  it.each([
    ["admin", ["task", "document", "upload", "event", "campaign", "person", "organization", "pipeline", "form", "fundraiser", "expense", "socialPost", "newsletter", "automation", "article", "linkInBio", "adCampaign", "autoDm", "course", "digitalProduct", "community"]],
    ["member", ["task", "document", "upload", "campaign", "person", "organization"]],
    ["viewer", []],
    ["guest", []],
    // Tasks moved to Office as its Tasks sub-grant (0193 copied every CRM grant to it): CRM alone no longer creates tasks, Office alone never did.
    ["collaborator;crm=manage", ["person", "organization", "pipeline", "form"]],
    ["collaborator;crm=manage;tasks=manage", ["task", "person", "organization", "pipeline", "form"]],
    ["collaborator;tasks=manage", ["task"]],
    ["collaborator;tasks=view", []],
    ["collaborator;campaigns=view;catalog=view", []],
    ["collaborator;catalog=manage;website=manage", ["article", "linkInBio", "course", "digitalProduct"]],
    ["collaborator;office=manage", ["document"]],
  ])("gates %s by the nav entry and the check the create page or dialog makes", (role, expected) => {
    expect(kinds(create(role, root))).toEqual(expected);
    for (const kind of phoneCreateKinds.filter((item) => (expected as string[]).includes(item.id))) {
      // The entry is visible to this viewer (sectionLabel applies the sidebar's own visibility rule, Settings entries included).
      const entry = navEntries.find((item) => item.id === kind.entryId)!;
      expect(sectionLabel(`${root}${entry.path}`, undefined, navEntries, { role, features }), `${role} ${kind.id} entry`).not.toBeNull();
      expect(canCreate(role, kind.permission), `${role} ${kind.id} permission`).toBe(true);
    }
  });
  it("shows nothing to a signed-out or unknown viewer", () => {
    expect(create(undefined)).toEqual([]);
  });
  it("searches group and label together, case-insensitively, and drops empty groups", () => {
    const groups = create("owner", root);
    expect(kinds(filterPhoneCreate(groups, "  ", label))).toEqual(kinds(groups));
    expect(kinds(filterPhoneCreate(groups, "POST", label))).toEqual(["socialPost"]);
    expect(filterPhoneCreate(groups, "store", label).map((group) => group.id)).toEqual(["store"]);
    expect(kinds(filterPhoneCreate(groups, "people form", label))).toEqual(["form"]);
    expect(filterPhoneCreate(groups, "zzz", label)).toEqual([]);
  });
  it("cycles the icon tint through the four prototype tones by place in the full list", () => {
    const items = create("owner", root).flatMap((group) => group.items);
    expect(items.slice(0, 5).map((item) => item.tone)).toEqual([0, 1, 2, 3, 0]);
  });
});

describe("phone header search", () => {
  const text = label;
  const pages = (groups: ReturnType<typeof filterPhoneSearch>) => groups.flatMap((group) => group.items.map((item) => item.id));
  it("lists every page of the viewer's phone menu, grouped by section, and matches tab, section and page names", () => {
    const tabs = phone("owner").tabs;
    expect(pages(filterPhoneSearch(tabs, "", text)).sort()).toEqual(ids("owner"));
    expect(pages(filterPhoneSearch(tabs, "ORGANIZ", text))).toContain("companies");
    const sections = tabs.flatMap((tab) => tab.sections.map((section) => section.id));
    expect(filterPhoneSearch(tabs, "", text).map((group) => group.id)).toEqual(sections);
    // A tab name matches all of its pages.
    const people = tabs.find((tab) => tab.id === "people")!;
    expect(pages(filterPhoneSearch(tabs, text(people.label), text))).toEqual(expect.arrayContaining(people.sections.flatMap((section) => section.items.map((item) => item.id))));
    expect(filterPhoneSearch(tabs, "zzz", text)).toEqual([]);
  });
  it("never lists a page the viewer cannot open", () => {
    expect(pages(filterPhoneSearch(phone("viewer").tabs, "", text)).sort()).toEqual(ids("viewer"));
  });
});

describe("phone menu flag", () => {
  it("is on by default everywhere, and off only with the emergency switch", () => {
    expect(phoneMenuEnabled({ NODE_ENV: "production" })).toBe(true);
    expect(phoneMenuEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(phoneMenuEnabled({ NODE_ENV: "test" })).toBe(true);
    expect(phoneMenuEnabled({ NODE_ENV: "production", HARVEST_PHONE_MENU: "enabled" })).toBe(true);
    expect(phoneMenuEnabled({ NODE_ENV: "production", HARVEST_PHONE_MENU: "disabled" })).toBe(false);
    expect(phoneMenuEnabled({ NODE_ENV: "test", HARVEST_PHONE_MENU: "disabled" })).toBe(false);
  });
});
