import { describe, expect, it } from "vitest";
import { accessAreas } from "../../src/lib/access-areas";
import { areaRows, featureCount, filterMembers, grantsPayload, inviteLink, openInvitations, setGrant, sortMembers, type Invitation, type MemberAccess } from "../../src/lib/member-access-ui";

const member = (over: Partial<MemberAccess>): MemberAccess => ({ userId: "u", role: "member", canManageAdmins: false, name: null, email: "x@example.test", grants: {}, ...over });

describe("Settings > Members helpers", () => {
  it("lists every area once, Tasks straight after Office", () => {
    const rows = areaRows();
    expect(rows.map((row) => row.area).sort()).toEqual([...accessAreas].sort());
    const office = rows.findIndex((row) => row.area === "office");
    expect(rows[office + 1]).toEqual({ area: "tasks", parent: "office" });
  });
  it("sends grants only with the collaborator role", () => {
    expect(grantsPayload("collaborator", { crm: "view", volunteers: "manage" })).toEqual({ crm: "view", volunteers: "manage" });
    expect(grantsPayload("member", { crm: "view" })).toEqual({});
    expect(grantsPayload("admin", { crm: "manage" })).toEqual({});
  });
  it("sets and clears one area", () => {
    expect(setGrant({ crm: "view" }, "crm", "manage")).toEqual({ crm: "manage" });
    expect(setGrant({ crm: "view", giving: "view" }, "crm", "none")).toEqual({ giving: "view" });
  });
  it("counts areas for collaborators only", () => {
    expect(featureCount(member({ role: "collaborator", grants: { crm: "view", tasks: "manage" } }))).toBe(2);
    expect(featureCount(member({ role: "admin" }))).toBeNull();
  });
  it("sorts by role then name, and filters by name, email and role", () => {
    const list = [member({ userId: "c", role: "viewer", name: "Cara" }), member({ userId: "a", role: "owner", name: "Zed" }), member({ userId: "b", role: "admin", name: "Ana", email: "ana@church.test" })];
    expect(sortMembers(list).map((item) => item.userId)).toEqual(["a", "b", "c"]);
    expect(filterMembers(list, "CHURCH", "all").map((item) => item.userId)).toEqual(["b"]);
    expect(filterMembers(list, "", "viewer").map((item) => item.userId)).toEqual(["c"]);
  });
  it("keeps open invitations only and marks the expired ones", () => {
    const at = (status: Invitation["status"], expiresAt: string): Invitation => ({ id: `${status}${expiresAt}`, email: "p@example.test", role: "member", canManageAdmins: false, status, expiresAt });
    const now = new Date("2026-12-05T12:00:00Z");
    const open = openInvitations([at("pending", "2026-12-19T12:00:00Z"), at("pending", "2026-12-01T12:00:00Z"), at("accepted", "2026-12-19T12:00:00Z"), at("revoked", "2026-12-19T12:00:00Z")], now);
    expect(open.map((item) => item.expired)).toEqual([false, true]);
  });
  it("offers Copy link only for an http(s) acceptUrl on the app's own origin", () => {
    const app = "https://harvest.test";
    expect(inviteLink({ id: "i", delivered: false }, app)).toBeNull();
    expect(inviteLink({ id: "i", acceptUrl: "https://harvest.test/api/workspace-invitations/accept#token=abc" }, app)).toBe("https://harvest.test/api/workspace-invitations/accept#token=abc");
    expect(inviteLink({ acceptUrl: "/api/workspace-invitations/accept#token=abc" }, app)).toBe("https://harvest.test/api/workspace-invitations/accept#token=abc");
    expect(inviteLink({ id: "i", link: "https://harvest.test/invite/abc" }, app)).toBeNull();
    expect(inviteLink({ acceptUrl: "https://elsewhere.test/accept#token=abc" }, app)).toBeNull();
    expect(inviteLink({ acceptUrl: "javascript:alert(1)" }, app)).toBeNull();
    expect(inviteLink({ acceptUrl: "//elsewhere.test/accept" }, app)).toBeNull();
    expect(inviteLink(null, app)).toBeNull();
  });
});
