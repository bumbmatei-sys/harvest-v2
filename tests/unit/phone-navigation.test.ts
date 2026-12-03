import { describe, expect, it } from "vitest";
import { navModes, phoneCreateActions, phoneTabs, resolveModeNavigation, resolvePhoneNavigation, type NavFeature } from "../../src/lib/navigation";
import { can } from "../../src/lib/permissions";
import { phoneMenuEnabled } from "../../src/server/phone-menu";

const tenantId = "00000000-0000-4000-8000-000000000001";
const root = `/workspaces/${tenantId}`;
const features: NavFeature[] = ["communities", "catalog", "events", "social", "office", "newsletter", "newsletterAutomations", "docs", "linkInBio", "blog", "discover", "giving", "fundraising"];
const phone = (role: string | undefined, pathname = `${root}/crm/people`, on: readonly NavFeature[] = features) => resolvePhoneNavigation({ tenantId, role, pathname, features: on });
const ids = (role: string | undefined, on?: readonly NavFeature[]) => phone(role, undefined, on).tabs.flatMap((tab) => tab.sections.flatMap((section) => section.items.map((item) => item.id))).sort();

describe("phone menu (Harvest Mobile M1)", () => {
  it("groups the sidebar's own entries into the prototype's bottom tabs, leaving out tabs with nothing to show", () => {
    expect(phoneTabs.map((tab) => tab.id)).toEqual(["home", "people", "assistant", "publish", "store"]);
    // The assistant entry is still planned, so its tab is hidden.
    expect(phone("owner").tabs.map((tab) => tab.id)).toEqual(["home", "people", "publish", "store"]);
  });
  it.each(["owner", "admin", "member", "viewer", undefined])("shows %s exactly what the per-mode sidebars show, minus Settings", (role) => {
    const sidebar = navModes.flatMap((mode) => resolveModeNavigation({ tenantId, role, pathname: root, features, mode }).groups.flatMap((group) => group.items.map((item) => item.id))).sort();
    expect(ids(role)).toEqual(sidebar);
  });
  it("hides entries whose feature is off", () => {
    expect(ids("owner", [])).not.toContain("planner");
    expect(phone("owner", undefined, []).tabs.map((tab) => tab.id)).not.toContain("publish");
  });
  it("marks the tab, section and page of the current route", () => {
    const nav = phone("owner", `${root}/crm/companies`);
    expect([nav.tab?.id, nav.section?.id]).toEqual(["people", "crm"]);
    expect(nav.section?.items.filter((item) => item.active).map((item) => item.id)).toEqual(["companies"]);
    expect(nav.tab?.sections.find((section) => section.id === "crm")?.href).toBe(`${root}/crm/people`);
  });
  it("shows the dock only on a section's own list page, never on detail, create or full-sidebar pages", () => {
    expect(phone("owner", `${root}/crm/people`).dock).toBe(true);
    expect(phone("owner", `${root}/campaigns`).dock).toBe(true);
    expect(phone("owner", `${root}/campaigns/new`).dock).toBe(false);
    expect(phone("owner", `${root}/contacts/00000000-0000-4000-8000-0000000000aa`).dock).toBe(false);
    expect(phone("owner", `${root}/mail`).dock).toBe(false);
    expect(phone("owner", `${root}/social/inbox`).dock).toBe(false);
    expect(phone("owner", `${root}/appearance`).dock).toBe(false);
    expect(phone("owner", root).dock).toBe(false);
  });
  it("offers only create pages whose section the viewer can see", () => {
    expect(phone("owner").create.map((item) => item.href)).toEqual(phoneCreateActions.map((action) => `${root}${action.path}`));
    expect(phone("owner", undefined, []).create.map((item) => item.id)).toEqual(["campaigns"]);
    for (const role of ["member", "viewer", "collaborator;campaigns=view;catalog=view"]) {
      const visible = new Set(ids(role));
      expect(phone(role).create.every((item) => visible.has(item.id)), role).toBe(true);
      // Every tile passes the check its create page makes, so no tile opens the no-access page.
      expect(phone(role).create.every((item) => can(role, phoneCreateActions.find((action) => action.entryId === item.id)!.permission)), role).toBe(true);
    }
    expect(phone("member").create.map((item) => item.id)).not.toContain("products");
    expect(phone("viewer").create).toEqual([]);
    expect(phone(undefined).create).toEqual([]);
  });
});

describe("phone menu flag", () => {
  it("is off in production unless enabled, and a preview cookie elsewhere", () => {
    expect(phoneMenuEnabled("on", { NODE_ENV: "production" })).toBe(false);
    expect(phoneMenuEnabled(undefined, { NODE_ENV: "production", HARVEST_PHONE_MENU: "enabled" })).toBe(true);
    expect(phoneMenuEnabled(undefined, { NODE_ENV: "development" })).toBe(false);
    expect(phoneMenuEnabled("on", { NODE_ENV: "test" })).toBe(true);
    expect(phoneMenuEnabled("yes", { NODE_ENV: "test" })).toBe(false);
    expect(phoneMenuEnabled("on", { NODE_ENV: "test", HARVEST_PHONE_MENU: "disabled" })).toBe(false);
  });
});
