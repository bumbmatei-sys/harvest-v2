import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { activityAccess, decodeCursor, encodeCursor, type ActivitySwitches } from "../../src/server/home-activity";
import { mayRead, trendOf, trendWeekStarts } from "../../src/server/home-overview";
import { recentAccess } from "../../src/server/recent-items";
import { roleToken } from "../../src/lib/access-areas";
import { resolvePhoneNavigation } from "../../src/lib/navigation";

// Harvest Mobile M3b: the gates of the Activity feed and Recently opened, the trend weeks, and the Home page pills. No database here.
const tenant = "00000000-0000-4000-8000-000000000001";
const on: ActivitySwitches = { communities: true, newsletter: true, giving: true, docs: true, blog: true };
const feed = (access: string, switches = on) => activityAccess((permission) => mayRead(tenant, access, permission), switches);
const recent = (access: string, switches = { communities: true, docs: true, blog: true, catalog: true }) => recentAccess((permission) => mayRead(tenant, access, permission), switches);

describe("activity feed gates", () => {
  it("gives an owner every kind and member names", () => {
    expect(feed("owner")).toEqual({ memberNames: true, kinds: { member_joined: true, newsletter_sent: true, gift_recorded: true, doc_updated: true, article_updated: true, task_completed: true } });
  });
  it("keeps the giving ledger, newsletters, articles and member names from a viewer", () => {
    const viewer = feed("viewer");
    expect(viewer.kinds).toMatchObject({ gift_recorded: false, newsletter_sent: false, article_updated: false, member_joined: true, task_completed: true });
    expect(viewer.memberNames).toBe(false);
  });
  it("follows a collaborator's area grants", () => {
    // 0193 copied every CRM grant to the Tasks sub-grant under Office: task activity follows the Tasks grant.
    expect(feed(roleToken("collaborator", { crm: "view" })).kinds).toMatchObject({ task_completed: false });
    const crm = feed(roleToken("collaborator", { crm: "view", tasks: "view" }));
    expect(crm.kinds).toMatchObject({ task_completed: true, member_joined: false, gift_recorded: false, doc_updated: false });
    expect(crm.memberNames).toBe(false);
  });
  it("leaves out a kind whose module is switched off, whatever the role", () => {
    expect(feed("owner", { communities: false, newsletter: false, giving: false, docs: false, blog: false }).kinds)
      .toEqual({ member_joined: false, newsletter_sent: false, gift_recorded: false, doc_updated: false, article_updated: false, task_completed: true });
  });
  it("round-trips a cursor and refuses a forged one", () => {
    const key = "doc_updated:0f1e2d3c-4b5a-4968-8776-655443322110";
    expect(decodeCursor(encodeCursor("2026-12-04T09:41:00.123456Z", key))).toEqual(["2026-12-04T09:41:00.123456Z", key]);
    expect(() => decodeCursor("not-a-cursor")).toThrow();
    expect(() => decodeCursor(Buffer.from(JSON.stringify(["2026-12-04T09:41:00Z", "x'; drop table docs"])).toString("base64url"))).toThrow();
  });
});

describe("recently opened gates", () => {
  it("lets an owner keep every kind", () => {
    expect(recent("owner")).toEqual({ doc: true, contact: true, campaign: true, community: true, article: true, form: true, product: true });
  });
  it("keeps people from a viewer without contacts:read", () => {
    expect(recent("viewer")).toMatchObject({ contact: false, community: true, campaign: true });
    // Articles and forms open only in their editors: a viewer has neither; products can be read.
    expect(recent("viewer")).toMatchObject({ article: false, form: false, product: true });
  });
  it("follows a collaborator's grants and the module switches", () => {
    expect(recent(roleToken("collaborator", { crm: "view" }))).toMatchObject({ contact: true, community: false, campaign: false, doc: false });
    expect(recent("owner", { communities: false, docs: false, blog: true, catalog: true })).toMatchObject({ community: false, doc: false, contact: true });
    expect(recent("owner", { communities: true, docs: true, blog: false, catalog: false })).toMatchObject({ article: false, product: false, form: true });
    expect(recent(roleToken("collaborator", { crm: "view" }))).toMatchObject({ article: false, product: false });
    expect(recent(roleToken("collaborator", { website: "manage", catalog: "view" }))).toMatchObject({ article: true, product: true, form: false, contact: false });
  });
});

describe("figure trend weeks", () => {
  it("lists twelve Mondays, oldest first, ending with this week's", () => {
    const weeks = trendWeekStarts("2026-12-04");
    expect(weeks).toHaveLength(12);
    expect(weeks.at(-1)).toBe("2026-11-30");
    expect(weeks[0]).toBe("2026-09-14");
    expect(trendWeekStarts("2026-11-30", 1)).toEqual(["2026-11-30"]);
  });
  it("starts at the earlier of the ministry's first week and the first week with rows, with zeros and no interior gaps after it", () => {
    const weeks = trendWeekStarts("2026-12-04", 4);
    expect(trendOf(weeks, "2026-11-16", new Map([["2026-11-23", 3]]))).toEqual([
      { week: "2026-11-09", value: null }, { week: "2026-11-16", value: 0 }, { week: "2026-11-23", value: 3 }, { week: "2026-11-30", value: 0 }]);
    // Back-dated rows start the series earlier: the weeks after them are zeros, not gaps, so the line never bridges a hole.
    expect(trendOf(weeks, "2026-11-30", new Map([["2026-11-09", 5]]))).toEqual([
      { week: "2026-11-09", value: 5 }, { week: "2026-11-16", value: 0 }, { week: "2026-11-23", value: 0 }, { week: "2026-11-30", value: 0 }]);
    // Rows older than the shown weeks do not move the start.
    expect(trendOf(weeks, "2026-11-23", new Map([["2026-10-05", 2]])).map((point) => point.value)).toEqual([null, null, 0, 0]);
  });
});

describe("Home page pills", () => {
  it("puts Dashboard then Activity in Overview, each active on its own page only", () => {
    const dashboard = resolvePhoneNavigation({ tenantId: tenant, role: "viewer", pathname: `/workspaces/${tenant}/home` });
    expect(dashboard.section?.items.map((item) => [item.id, item.active])).toEqual([["homeOverview", true], ["homeActivity", false]]);
    const activity = resolvePhoneNavigation({ tenantId: tenant, role: "viewer", pathname: `/workspaces/${tenant}/home/activity` });
    expect(activity.section?.items.map((item) => [item.id, item.active])).toEqual([["homeOverview", false], ["homeActivity", true]]);
    expect([activity.tab?.id, activity.section?.id, activity.dock]).toEqual(["home", "overview", true]);
  });
});
