import { describe, expect, it } from "vitest";
import { filterPhoneCreate, freeCreateGroups, freeTabRow, freeTabs, phoneDockRow, resolveFreePhoneNavigation, type NavLabelKey } from "../../src/lib/navigation";
import { ForumIcon } from "@/lib/phone-icons";
import messages from "../../messages/en.json";

// Free (personal) app phone menu (Harvest Mobile M2, founder 4 Dec 2026; prototype freeNavs).
const shell = messages.ComponentsAppShell as unknown as Record<string, string>;
const label = (key: NavLabelKey) => shell[key];
const hrefs = { all: "/discover?q=x", community: "/discover?q=x&type=community", course: "/discover?q=x&type=course", product: "/discover?q=x&type=product" };

describe("free app phone menu (M2)", () => {
  it("has the prototype's five tabs with their sections and pages, every label translated", () => {
    expect(freeTabs.map((tab) => label(tab.label))).toEqual(["Home", "Discover", "Library", "Bible", "Events"]);
    expect(freeTabs.map((tab) => tab.sections.map((section) => label(section.label)))).toEqual([["Overview", "Communities"], ["Discover"], ["Your library"], ["Scripture"], ["Gatherings"]]);
    for (const tab of freeTabs) for (const section of tab.sections) for (const page of section.pages) expect(label(page.label), page.id).toBeTruthy();
    expect(freeTabs[1].sections[0].pages.map((page) => label(page.label))).toEqual(["All", "Courses", "Communities", "Products"]);
  });

  it("opens Discover with its type pills, keeping the open search in each link", () => {
    const { nav } = resolveFreePhoneNavigation({ tab: "discover", signedIn: true, discover: { hrefs, active: "course" } });
    expect(nav.tab?.id).toBe("discover");
    expect(nav.tabs.map((tab) => [tab.id, tab.active])).toEqual([["home", false], ["discover", true], ["library", false], ["bible", false], ["events", false]]);
    expect(nav.section?.items.map((item) => [item.id, item.href, item.active])).toEqual([["all", hrefs.all, false], ["course", hrefs.course, true], ["community", hrefs.community, false], ["product", hrefs.product, false]]);
    expect(nav.create.map((group) => group.id)).toEqual(["personal"]);
    expect(nav.dock).toBe(true);
  });

  it("sends Home to the free-account home, through sign-in for a visitor", () => {
    expect(resolveFreePhoneNavigation({ tab: "discover", signedIn: true }).nav.tabs[0].href).toBe("/account/welcome");
    expect(resolveFreePhoneNavigation({ tab: "discover", signedIn: false }).nav.tabs[0].href).toBe("/sign-in?next=%2Faccount%2Fwelcome");
  });

  it("opens Library on My learning, Bible on the reader, Events on its own screen, and leaves unbuilt pages out of search", () => {
    const { nav, search } = resolveFreePhoneNavigation({ tab: "bible", signedIn: true });
    expect(nav.tabs.slice(2).map((tab) => tab.href)).toEqual(["/account/learning", "/bible", "/account/events"]);
    expect(nav.section?.items.map((item) => [item.id, item.href, item.active])).toEqual([["read", "/bible", true], ["plans", "/bible/plans", false], ["bookmarks", "/account/bible/saved", false]]);
    expect(search.map((tab) => tab.id)).toEqual(["home", "discover", "library", "bible", "events"]);
    expect(search[3].sections.flatMap((section) => section.items.map((item) => item.id))).toEqual(["read", "plans", "bookmarks"]);
    expect(search[2].sections.flatMap((section) => section.items.map((item) => item.href))).toEqual(["/account/learning", "/account/notes", "/account/resources"]);
    expect(search.flatMap((tab) => tab.sections.flatMap((section) => section.items.map((item) => item.href)))).not.toContain("/coming-soon/bible");
    expect(search[3].sections.flatMap((section) => section.items.map((item) => item.href))).toContain("/bible/plans");
    // A visitor reads without signing in; Saved verses signs in first.
    expect(resolveFreePhoneNavigation({ tab: "bible", signedIn: false }).nav.section?.items.map((item) => item.href)).toEqual(["/bible", "/bible/plans", "/sign-in?next=%2Faccount%2Fbible%2Fsaved"]);
    expect(search[0].sections.flatMap((section) => section.items.map((item) => item.id))).toEqual(["dashboard", "activity", "yours", "discoverCommunities"]);
  });
});

describe("Library pills (free app follow-ups, 12 Dec 2026)", () => {
  it("open Learning, Notes and Resources (Downloads is a chip on Resources), never Coming soon; a visitor signs in first", () => {
    const pills = (signedIn: boolean) => resolveFreePhoneNavigation({ tab: "library", page: "resources", signedIn }).nav.section!.items.map((item) => [item.id, item.href, item.active]);
    expect(pills(true)).toEqual([["learning", "/account/learning", false], ["notes", "/account/notes", false], ["resources", "/account/resources", true]]);
    expect(pills(false).map(([, href]) => href)).toEqual(["/account/learning", "/account/notes", "/account/resources"].map((href) => `/sign-in?next=${encodeURIComponent(href)}`));
  });
});

describe("dock pill row (founder, 11 Dec 2026)", () => {
  it("draws no dock pill row (the pages are the header's underline tabs, freeTabRow)", () => {
    // Home > Overview has Dashboard and Activity; its pages and Yours become the tabs Dashboard, Activity, Communities.
    const home = resolveFreePhoneNavigation({ tab: "home", page: "dashboard", signedIn: true }).nav;
    expect(home.section?.items.map((item) => [item.id, item.href, item.active])).toEqual([["dashboard", "/account/welcome", true], ["activity", "/account/activity", false]]);
    expect(phoneDockRow(home).pills).toBeNull();
    expect(freeTabRow(home.tab!).sections.map((section) => [section.id, section.label, section.active])).toEqual([["dashboard", "phoneDashboard", true], ["activity", "phoneActivity", false], ["yours", "communities", false]]);
    const events = resolveFreePhoneNavigation({ tab: "events", signedIn: true }).nav;
    expect(events.section?.items).toHaveLength(3);
    const discover = resolveFreePhoneNavigation({ tab: "discover", signedIn: true, discover: { hrefs, active: "all" } }).nav;
    expect(phoneDockRow(discover).pills).toBeNull();
    expect(freeTabRow(discover.tab!).sections.map((section) => section.id)).toEqual(["all", "course", "community", "product"]);
  });
  it("keeps the + on a Home section page even without pills", () => {
    const nav = { section: { id: "s", label: "overview" as NavLabelKey, items: [], href: "/", active: true }, create: [{ id: "g", label: "office" as NavLabelKey, items: [] }],
      landing: true, tab: { id: "home" as const, label: "phoneHome" as NavLabelKey, icon: (() => null) as never, sections: [], href: "/", active: true } };
    expect(phoneDockRow(nav as never)).toEqual({ pills: null, create: true });
  });

});

// FA-1 + FA-3 (founder approval, 11-12 Dec 2026): the hold menu's section icons and the free + sheet.
describe("free app phone menu (FA-1, FA-3)", () => {
  const create = { communities: [{ slug: "grace-youth", name: "Grace Youth", categoryId: "11111111-1111-4111-8111-111111111111" }, { slug: "prayer-room", name: "Prayer Room", categoryId: "22222222-2222-4222-8222-222222222222" }] };
  const dock = (tab: Parameters<typeof resolveFreePhoneNavigation>[0]["tab"], page?: string, signedIn = true) => phoneDockRow(resolveFreePhoneNavigation({ tab, page, signedIn, create }).nav);
  it("gives the Home sections their hold-menu icons and marks the open one", () => {
    const home = resolveFreePhoneNavigation({ tab: "home", page: "dashboard", signedIn: true }).nav.tab!;
    expect(home.sections.map((section) => [section.id, Boolean(section.icon), section.active])).toEqual([["overview", true, true], ["communities", true, false]]);
  });
  it("lists a community post per postable community, opening that forum's composer", () => {
    const [group] = freeCreateGroups(create);
    expect(group.id).toBe("communityPost");
    expect(label(group.label)).toBe("Community post");
    expect(group.items.map((item) => [item.text, item.href])).toEqual([
      ["Grace Youth", "/communities/grace-youth/forum?new=11111111-1111-4111-8111-111111111111"],
      ["Prayer Room", "/communities/prayer-room/forum?new=22222222-2222-4222-8222-222222222222"],
    ]);
    expect(group.items.every((item) => item.icon === ForumIcon)).toBe(true);
    expect(filterPhoneCreate([group], "prayer", label)[0].items.map((item) => item.text)).toEqual(["Prayer Room"]);
    expect(filterPhoneCreate([group], "community post", label)[0].items).toHaveLength(2);
    expect(freeCreateGroups({ communities: [] })).toEqual([]);
  });
  it("shows the + on every signed-in screen, never to a visitor (navigation reference, 19 Dec 2026)", () => {
    for (const [tab, page] of [["home", "yours"], ["home", "dashboard"], ["home", "activity"], ["library", "notes"], ["bible", undefined], ["events", undefined], ["discover", undefined]] as const)
      expect(dock(tab, page).create, `${tab} ${page}`).toBe(true);
    expect(dock("home", "yours", false).create).toBe(false);
  });
  it("offers the person's own rows: Note and Reminder always, New message only with a community to message in", () => {
    const rows = (options?: Parameters<typeof resolveFreePhoneNavigation>[0]["create"]) => resolveFreePhoneNavigation({ tab: "home", signedIn: true, create: options }).nav.create.flatMap((group) => group.items);
    expect(rows().map((item) => [item.id, item.quick?.kind])).toEqual([["personalNote", "myNote"], ["personalReminder", "myReminder"]]);
    expect(rows({ communities: [], message: [{ slug: "grace-youth", name: "Grace Youth" }] }).map((item) => item.id)).toEqual(["personalNote", "newMessage", "personalReminder"]);
    for (const item of rows()) expect(label(item.label), item.id).toBeTruthy();
    // The earlier menu (flag off) has no + on Discover or Library > Resources, even with something to create.
    const off = (tab: "discover" | "library", page?: string) => resolveFreePhoneNavigation({ tab, page, signedIn: true, unified: false, create,
      ...(tab === "discover" ? { discover: { hrefs, active: "course" as const } } : {}) }).nav.create;
    expect(off("discover")).toEqual([]);
    expect(off("library", "resources")).toEqual([]);
    // It keeps its community posts elsewhere.
    expect(resolveFreePhoneNavigation({ tab: "home", page: "dashboard", signedIn: true, unified: false, create }).nav.create.map((group) => group.id)).toEqual(["communityPost"]);
  });
});
