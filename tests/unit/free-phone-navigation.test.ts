import { describe, expect, it } from "vitest";
import { freeTabs, resolveFreePhoneNavigation, type NavLabelKey } from "../../src/lib/navigation";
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
    expect(freeTabs[1].sections[0].pages.map((page) => label(page.label))).toEqual(["All", "Communities", "Courses", "Products"]);
  });

  it("opens Discover with its type pills, keeping the open search in each link, and no + button", () => {
    const { nav } = resolveFreePhoneNavigation({ tab: "discover", signedIn: true, discover: { hrefs, active: "course" } });
    expect(nav.tab?.id).toBe("discover");
    expect(nav.tabs.map((tab) => [tab.id, tab.active])).toEqual([["home", false], ["discover", true], ["library", false], ["bible", false], ["events", false]]);
    expect(nav.section?.items.map((item) => [item.id, item.href, item.active])).toEqual([["all", hrefs.all, false], ["community", hrefs.community, false], ["course", hrefs.course, true], ["product", hrefs.product, false]]);
    expect(nav.create).toEqual([]);
    expect(nav.dock).toBe(true);
  });

  it("sends Home to the free-account home, through sign-in for a visitor", () => {
    expect(resolveFreePhoneNavigation({ tab: "discover", signedIn: true }).nav.tabs[0].href).toBe("/account/welcome");
    expect(resolveFreePhoneNavigation({ tab: "discover", signedIn: false }).nav.tabs[0].href).toBe("/sign-in?next=%2Faccount%2Fwelcome");
  });

  it("opens Library on My learning, Bible and Events on the shared Coming soon screen, and leaves unbuilt pages out of search", () => {
    const { nav, search } = resolveFreePhoneNavigation({ tab: "bible", signedIn: true });
    expect(nav.tabs.slice(2).map((tab) => tab.href)).toEqual(["/account/learning", "/coming-soon/bible", "/coming-soon/events"]);
    expect(nav.section?.items.map((item) => [item.id, item.active])).toEqual([["read", true], ["plans", false], ["bookmarks", false]]);
    expect(search.map((tab) => tab.id)).toEqual(["home", "discover", "library"]);
    expect(search[2].sections.flatMap((section) => section.items.map((item) => item.href))).toEqual(["/account/learning", "/account/notes"]);
    expect(search.flatMap((tab) => tab.sections.flatMap((section) => section.items.map((item) => item.href)))).not.toContain("/coming-soon/bible");
    expect(search[0].sections.flatMap((section) => section.items.map((item) => item.id))).toEqual(["dashboard", "yours", "discoverCommunities"]);
  });
});
