import { describe, expect, it } from "vitest";
import { openSection, resolveSettingsSections, settingsHome, showsTaskReminders, notificationAreasFor, settingsGroups, settingsSectionIds, settingsViewer, type SettingsViewer } from "../../src/lib/settings-sections";

const viewer = (role: string | undefined, over: { hasMinistry?: boolean; features?: SettingsViewer["features"]; communities?: boolean } = {}) =>
  settingsViewer({ role, hasMinistry: over.hasMinistry ?? true, features: over.features ?? ["social"], settings: { communities: over.communities === false ? undefined : [] } });
const ids = (v: SettingsViewer) => resolveSettingsSections(v).map((section) => section.id);

describe("settings sections by role", () => {
  it("shows You and Ministry, with Church network, to an owner", () => {
    expect(ids(viewer("owner"))).toEqual(["profile", "account", "appearance", "ministry", "plan", "members", "churchNetwork", "connections", "crm"]);
  });
  it("shows Plan and usage to owners only: an admin, a collaborator with Settings and a member do not see it (plan:read is owner only)", () => {
    expect(ids(viewer("owner"))).toContain("plan");
    expect(ids(viewer("admin"))).not.toContain("plan");
    expect(ids(viewer("collaborator;settings=manage"))).not.toContain("plan");
    expect(ids(viewer("member"))).not.toContain("plan");
    expect(openSection("plan", resolveSettingsSections(viewer("admin")))).toBe("profile");
  });
  it("shows You and Ministry without Church network to an admin (the church network routes are owner only)", () => {
    expect(ids(viewer("admin"))).toEqual(["profile", "account", "appearance", "ministry", "members", "connections", "crm"]);
    expect(ids(viewer("collaborator;settings=manage"))).not.toContain("churchNetwork");
    expect(openSection("churchNetwork", resolveSettingsSections(viewer("admin")))).toBe("profile");
  });
  it("shows Referrals (liaisons) to owners and admins only while referrals are on", () => {
    expect(ids(viewer("owner", { features: ["social", "churchReferrals"] }))).toEqual(["profile", "account", "appearance", "ministry", "plan", "members", "churchNetwork", "referrals", "connections", "crm"]);
    expect(ids(viewer("admin", { features: ["churchReferrals"] }))).toContain("referrals");
    expect(ids(viewer("collaborator;settings=manage", { features: ["churchReferrals"] }))).not.toContain("referrals");
    expect(ids(viewer("member", { features: ["churchReferrals"] }))).not.toContain("referrals");
    expect(ids(viewer("owner"))).not.toContain("referrals");
  });
  it.each(["member", "viewer"])("shows only You to %s", (role) => {
    expect(ids(viewer(role))).toEqual(["profile", "account", "appearance"]);
  });
  it("keeps Members for owners and admins: a collaborator with Settings sees Ministry details but not Members (members:write is owner/admin only)", () => {
    expect(ids(viewer("collaborator;settings=manage"))).toContain("ministry");
    expect(ids(viewer("collaborator;settings=manage"))).not.toContain("members");
    expect(openSection("members", resolveSettingsSections(viewer("member")))).toBe("profile");
  });
  it("shows only You when no ministry is open (the profile page, the ministry list)", () => {
    expect(ids(viewer("owner", { hasMinistry: false }))).toEqual(["profile", "account", "appearance"]);
    expect(ids(viewer(undefined, { hasMinistry: false }))).toEqual(["profile", "account", "appearance"]);
  });
  it("hides Profile while the member-profile routes are off, and Connections while Social is off", () => {
    expect(ids(viewer("owner", { communities: false }))).not.toContain("profile");
    expect(ids(viewer("owner", { features: [] }))).toEqual(["profile", "account", "appearance", "ministry", "plan", "members", "churchNetwork", "crm"]);
  });
  it("lists no section that has no screen yet (Privacy and data, Billing)", () => {
    expect(settingsSectionIds).toEqual(["profile", "account", "appearance", "ministry", "plan", "members", "churchNetwork", "referrals", "connections", "crm"]);
    expect(settingsGroups).toEqual(["you", "ministry"]);
  });
  it("gives every section its own icon and puts the groups in order", () => {
    const sections = resolveSettingsSections(viewer("owner"));
    expect(new Set(sections.map((section) => section.icon)).size).toBe(sections.length);
    expect(sections.map((section) => section.group)).toEqual(["you", "you", "you", "ministry", "ministry", "ministry", "ministry", "ministry", "ministry"]);
  });
});

describe("deep link", () => {
  const sections = resolveSettingsSections(viewer("member"));
  it("stays closed without a settings parameter", () => { expect(openSection(null, sections)).toBeNull(); });
  it("opens the named section the viewer may see", () => { expect(openSection("account", sections)).toBe("account"); });
  it("falls back to the first available section for an unknown or forbidden one", () => {
    expect(openSection("connections", sections)).toBe("profile");
    expect(openSection("", sections)).toBe("profile");
    expect(openSection("nope", sections)).toBe("profile");
  });
});

describe("phone Settings list", () => {
  it("treats home as an unknown section on desktop (the first section opens)", () => {
    const sections = resolveSettingsSections(viewer("owner"));
    expect(settingsHome).toBe("home");
    expect(openSection(settingsHome, sections)).toBe("profile");
  });
  it("offers the task reminder switches only in a ministry, to roles that can read tasks", () => {
    for (const role of ["owner", "admin", "member", "viewer"]) expect(showsTaskReminders({ hasMinistry: true, role }), role).toBe(true);
    expect(showsTaskReminders({ hasMinistry: false, role: "owner" })).toBe(false);
    expect(showsTaskReminders({ hasMinistry: true })).toBe(false);
    expect(showsTaskReminders({ hasMinistry: true, role: "nobody" })).toBe(false);
  });
});

describe("notification areas on the phone Settings list (M21)", () => {
  const all = ["communities", "social", "office"] as const;
  it("lists every area for an owner with every feature on, in a fixed order", () => {
    expect(notificationAreasFor({ role: "owner", features: all })).toEqual(["communities", "office", "social", "taskAssignments", "volunteers", "ministryAdministration"]);
  });
  it("leaves out an area whose feature is off", () => {
    expect(notificationAreasFor({ role: "owner", features: [] })).toEqual(["taskAssignments", "volunteers", "ministryAdministration"]);
  });
  it("gives a member no Ministry admin switch and no area their role cannot reach", () => {
    const member = notificationAreasFor({ role: "member", features: all });
    expect(member).not.toContain("ministryAdministration");
    expect(member).toContain("communities");
    expect(notificationAreasFor({ role: undefined, features: all })).toEqual([]);
  });
});
