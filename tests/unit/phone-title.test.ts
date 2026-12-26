import { describe, expect, it } from "vitest";
import { freeTabIds, resolveFreePhoneNavigation, type NavFeature } from "../../src/lib/navigation";
import { resolveUnifiedPhoneNavigation } from "../../src/lib/unified-navigation";
import { resolveCompactPhone, type CompactGroup } from "../../src/lib/compact-phone-navigation";
import { phoneTitleMenu } from "../../src/lib/phone-title";

const on: NavFeature[] = ["communities", "livestream", "catalog", "readingPlans", "events", "social", "office", "newsletter", "newsletterAutomations",
  "docs", "linkInBio", "blog", "discover", "giving", "fundraising", "churchReferrals", "ministers", "churchRequests", "ads", "bookings"];
/** Everything on, nothing on, each part alone switched off, and the two "off" switches. */
const featureSets: NavFeature[][] = [on, [], ...on.map((off) => on.filter((feature) => feature !== off)), [...on, "organizationsOff", "pipelinesOff"]];
const roles = ["owner", "admin", "member", "viewer", "guest", "collaborator;crm=view", "collaborator;tasks=view", "collaborator;giving=view", "collaborator;newsletter=view"];
const audiences = ["church", "ministry_nonprofit", "evangelist_missionary", "creator", undefined] as const;
const all = (model: ReturnType<typeof resolveCompactPhone>): CompactGroup[] => [...model.fixed, ...model.tools];
const title = (group: CompactGroup) => phoneTitleMenu({ home: group.id === "home", homeOpens: "switcher", pages: group.pages.length });

describe("The phone title over the whole page registry", () => {
  it("opens pages only for an app with two or more pages this person can open, in every ministry type, role and switched-off part", () => {
    const plain = new Set<string>(), lists = new Set<string>();
    for (const audience of audiences) for (const role of roles) for (const features of featureSets) {
      const viewer = { tenantId: "demo", role, audience, features };
      const model = resolveCompactPhone({ mode: "ministry", nav: resolveUnifiedPhoneNavigation({ ...viewer, pathname: "/workspaces/demo" }) });
      for (const group of all(model)) {
        const menu = title(group);
        expect(menu, `${role} ${group.id} ${group.pages.length}`).toBe(group.id === "home" ? "switcher" : group.pages.length > 1 ? "pages" : null);
        // A list never offers the same screen twice: two rows must be two places.
        if (menu === "pages") { lists.add(group.id); expect(new Set(group.pages.map((page) => page.href)).size, group.id).toBeGreaterThan(1); }
        else if (menu === null) plain.add(group.id);
      }
    }
    // The founder's examples: Tasks and Projects have one page; Giving has several.
    for (const id of ["tasks", "projects"]) { expect(plain.has(id), id).toBe(true); expect(lists.has(id), id).toBe(false); }
    expect(lists.has("giving")).toBe(true);
    // A role or a switched-off part can leave one page of an app that otherwise has several.
    expect([...plain].filter((id) => lists.has(id)).length).toBeGreaterThan(0);
  });

  it("follows the same rule in the personal app, signed in or out", () => {
    for (const tab of freeTabIds) for (const signedIn of [false, true]) {
      const model = resolveCompactPhone({ mode: "personal", ...resolveFreePhoneNavigation({ tab, signedIn }) });
      for (const group of all(model)) {
        const home = group.id === "home";
        expect(phoneTitleMenu({ home, homeOpens: signedIn ? "account" : null, pages: group.pages.length }), `${tab} ${group.id}`)
          .toBe(home ? (signedIn ? "account" : null) : group.pages.length > 1 ? "pages" : null);
      }
    }
  });

  it("keeps a screen's own picker (Mail's folders) on a one-page app, and never on Home", () => {
    expect(phoneTitleMenu({ home: false, homeOpens: "switcher", published: true, pages: 1 })).toBe("action");
    expect(phoneTitleMenu({ home: true, homeOpens: "switcher", published: true, pages: 1 })).toBe("switcher");
  });
});
