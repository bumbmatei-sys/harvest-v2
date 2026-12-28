import { describe, it, expect } from "vitest";
import { freeTabIds, resolveFreePhoneNavigation, type NavFeature, type PhoneTab } from "../../src/lib/navigation";
import { resolveUnifiedPhoneNavigation } from "../../src/lib/unified-navigation";
import { compactKey, hasCreatePriority, ministryCompactIds, nextOverlay, personalSuggestedHere, resolveCompactPhone, suggestedCreateKinds } from "../../src/lib/compact-phone-navigation";

const features: NavFeature[] = ["communities", "catalog", "events", "social", "office", "newsletter",
  "newsletterAutomations", "docs", "linkInBio", "blog", "discover", "giving", "fundraising", "churchReferrals"];
const ministry = (pathname = "/workspaces/demo") => resolveUnifiedPhoneNavigation({ tenantId: "demo", role: "owner", features, pathname });
const items = (tabs: PhoneTab[]) => tabs.flatMap(tab => tab.sections.flatMap(section => section.items));
const groups = (model: ReturnType<typeof resolveCompactPhone>) => [...model.fixed, ...model.tools];

describe("Compact phone projection", () => {
  it("places every visible page once and preserves every authorized action across grants and feature sets", () => {
    for (const role of ["owner", "admin", "member", "viewer", "guest", "collaborator;crm=view;tasks=view"]) {
      for (const enabled of [features, [], ["social", "newsletter"] as NavFeature[]]) {
        const nav = resolveUnifiedPhoneNavigation({ tenantId: "demo", role, features: enabled, pathname: "/workspaces/demo" });
        const model = resolveCompactPhone({ mode: "ministry", nav });
        const ids = groups(model).flatMap(group => group.pages.map(item => item.href));
        expect(ids.sort()).toEqual(items(nav.tabs).map(item => item.href).sort());
        expect(model.tools.some(group => group.id === "more")).toBe(false);
        const allowed = nav.dock ? nav.create.flatMap(group => group.items.map(item => item.href)) : [];
        expect(model.create.flatMap(group => group.items.map(item => item.href)).sort()).toEqual(allowed.sort());
      }
    }
  });

  it("uses built personal pages and preserves signed-out destinations including Events", () => {
    for (const tab of freeTabIds) for (const signedIn of [false, true]) {
      const result = resolveFreePhoneNavigation({ tab, signedIn });
      const model = resolveCompactPhone({ mode: "personal", ...result });
      const actual = groups(model).flatMap(group => group.pages);
      // Home's own "Discover" link to communities is left to Discover's Communities row.
      expect(actual.map(item => item.href).sort()).toEqual(items(result.search).filter(item => item.id !== "discoverCommunities").map(item => item.href).sort());
      // Plans is a built page now (reading plans), with its own address.
      // It shows whenever the Bible tab's pages do.
      expect(actual.filter(item => item.id === "plans").map(item => item.href)).toEqual(items(result.search).filter(item => item.id === "plans").map(() => "/bible/plans"));
      expect(items(result.search).some(item => item.id === "plans")).toBe(true);
      // Connect (the person's chats) is a screen outside the free navigation: phone-apps' personalApps adds it to the dock while its gate is open.
      expect(model.fixed.map(group => group.id)).toEqual(["home", "discover"]);
      expect(model.tools.some(group => group.id === "more")).toBe(false);
      if (tab === "events") expect(model.selected?.id).toBe("events");
      if (!signedIn) expect(model.create).toEqual([]);
    }
  });

  it("uses the current route before memory, remembers the tool on Home, rejects stale or invalid storage", () => {
    const nav = ministry();
    const input = { mode: "ministry" as const, nav };
    const project = items(nav.tabs).find(item => item.id === "campaigns")!;
    const open = resolveCompactPhone({ ...input, nav: ministry(project.href) }, '{"last":"giving"}');
    expect(open.selected?.id).toBe("projects");
    expect(resolveCompactPhone(input, open.nextRaw).selected?.id).toBe("projects");
    expect(resolveCompactPhone(input, "{").selected).toBe(undefined);
    const invalid = resolveCompactPhone(input, '{"last":"https://example.org","favorites":["people","people","invalid"]}');
    expect(invalid.selected).toBe(undefined);
    expect(invalid.favorites.map(f => f.id)).toEqual(["people"]);
    expect(resolveCompactPhone(input, '{"favorites":[]}').favorites).toEqual([]);
  });

  it("orders the existing sheet, respects Create suppression and leaves the source untouched", () => {
    const base = ministry();
    const task = items(base.tabs).find(item => item.id === "tasks")!;
    const nav = ministry(task.href);
    const before = JSON.stringify(nav.create);
    const input = { mode: "ministry" as const, nav };
    expect(resolveCompactPhone(input).create[0].items[0].id).toBe("task");
    expect(JSON.stringify(nav.create)).toBe(before);
    expect(resolveCompactPhone({ ...input, nav: { ...nav, createHere: false } }).create).toEqual([]);
    expect(resolveCompactPhone({ ...input, nav: { ...nav, dock: false } }).create).toEqual([]);
  });

  it("isolates users, modes and tenants and never stacks trays", () => {
    const keys = ["a", "b"].flatMap(userId => [compactKey({ mode: "personal", userId }),
      ...["a", "b"].map(tenantId => compactKey({ mode: "ministry", userId, tenantId }))]);
    expect(new Set(keys).size).toBe(6);
    expect(nextOverlay("apps", "edit")).toBe("edit");
    expect(nextOverlay("edit", "create")).toBe("create");
    expect(nextOverlay("apps", "apps")).toBe("closed");
    expect(nextOverlay("create", "dismiss")).toBe("closed");
  });
});

it("limits Personal creation to eligible community composers and preserves encoded links", () => {
  const create = { communities: [{ slug: "test team", name: "Team", categoryId: "a&b" }] };
  for (const signedIn of [true, false]) {
    const result = resolveFreePhoneNavigation({ tab: "home", page: "yours", signedIn, create });
    const model = resolveCompactPhone({ mode: "personal", ...result });
    expect(model.active).toBe("communities");
    expect(model.create.flatMap(group => group.items.map(item => item.href))).toEqual(
      signedIn ? ["/account/notes", "/account/calendar", "/account/calendar?new=1", "/communities/test%20team/forum?new=a%26b"] : [],
    );
    const home = resolveFreePhoneNavigation({ tab: "home", signedIn, create });
    // Elsewhere too (navigation reference, 19 Dec 2026): the person can always add a note or reminder.
    expect(resolveCompactPhone({ mode: "personal", ...home }).create.length > 0).toBe(signedIn);
  }
});

it("drops a revoked tool immediately and retains new eligible pages under More", () => {
  const nav = ministry();
  const first = nav.tabs[0];
  const section = first.sections[0];
  const item = { ...section.items[0], id: "future", href: "/workspaces/demo/future", active: true };
  const tabs = [{ ...first, sections: [{ ...section, items: [item] }] }];
  const model = resolveCompactPhone({ mode: "ministry", nav: { ...nav, tabs, create: [] } },
    '{"last":"finance","favorites":["finance"]}');
  expect(model.favorites).toEqual([]);
  expect(model.selected?.id).toBe("more");
  expect(model.tools[0].target).toBe(item);
});

describe("suggested create kinds", () => {
  it("names the open app's kinds, and none without an app", () => {
    expect(suggestedCreateKinds("people").has("person")).toBe(true);
    expect(suggestedCreateKinds("people").has("gift")).toBe(false);
    expect(suggestedCreateKinds(undefined).size).toBe(0);
  });

  it("gives every ministry app except home an explicit priority entry", () => {
    for (const id of ministryCompactIds) {
      if (id === "home") {
        expect(hasCreatePriority(id), "home stays intentionally empty").toBe(false);
        expect(suggestedCreateKinds(id).size, "home suggests nothing").toBe(0);
      } else {
        expect(hasCreatePriority(id), `${id} should have an explicit priority entry`).toBe(true);
        expect(suggestedCreateKinds(id).size, `${id} should suggest at least one action`).toBeGreaterThan(0);
      }
    }
  });

  it("keeps personal calendar suggesting personalReminder rather than personalEvent", () => {
    expect(personalSuggestedHere.calendar).toEqual(["personalReminder"]);
    expect(personalSuggestedHere.notes).toEqual(["personalNote"]);
    expect(personalSuggestedHere.connect).toEqual(["newMessage"]);
  });
});
