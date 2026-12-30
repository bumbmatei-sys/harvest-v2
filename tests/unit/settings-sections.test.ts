import { describe, expect, it } from "vitest";
import { sectionsForContext, openSection, resolveSettingsSections, settingsHome, showsTaskReminders, notificationAreasFor, settingsGroups, settingsSectionIds, settingsViewer, screenAllowed, screensOf, splitSettingsKey, connectionParts, type SettingsViewer } from "../../src/lib/settings-sections";

const viewer = (role: string | undefined, over: { hasMinistry?: boolean; features?: SettingsViewer["features"]; communities?: boolean } = {}) =>
  settingsViewer({ role, hasMinistry: over.hasMinistry ?? true, features: over.features ?? ["social"], settings: { communities: over.communities === false ? undefined : [] } });
const ids = (v: SettingsViewer) => resolveSettingsSections(v).map((section) => section.id);

const you = ["profile", "account", "appearance", "notifications", "ministries", "privacy", "security"];
const personal = ["saved", "help"];
const staffCore = ["ministry", "members", "connections", "modules", "data"];

describe("settings sections by role", () => {
  it("shows You, Ministry, Your activity and Support to an owner, in the reference order, with Plan and Connections", () => {
    expect(ids(viewer("owner"))).toEqual([...you, "ministry", "plan", "members", "connections", "modules", "data", ...personal]);
  });
  it("shows Plan and usage to owners only: an admin, a collaborator with Settings and a member do not see it (plan:read is owner only)", () => {
    expect(ids(viewer("owner"))).toContain("plan");
    expect(ids(viewer("admin"))).not.toContain("plan");
    expect(ids(viewer("collaborator;settings=manage"))).not.toContain("plan");
    expect(ids(viewer("member"))).not.toContain("plan");
    expect(openSection("plan", resolveSettingsSections(viewer("admin")))).toBe("profile");
  });
  it("keeps the church network owner-only inside Connections: an admin still sees Connections but not the network, and the old section links land on the Connections screens", () => {
    expect(ids(viewer("admin"))).toEqual([...you, ...staffCore, ...personal]);
    expect(connectionParts("owner", []).network).toBe(true);
    expect(connectionParts("admin", []).network).toBe(false);
    expect(connectionParts("collaborator;settings=manage", []).network).toBe(false);
    expect(splitSettingsKey("churchNetwork")).toEqual({ section: "connections", screen: "network", detail: null });
    expect(splitSettingsKey("referrals")).toEqual({ section: "connections", screen: "referrals", detail: null });
  });
  it("shows Referrals (liaisons) to owners and admins only while referrals are on, and Connections opens for them even without social", () => {
    expect(connectionParts("owner", ["churchReferrals"]).referrals).toBe(true);
    expect(connectionParts("admin", ["churchReferrals"]).referrals).toBe(true);
    expect(connectionParts("collaborator;settings=manage", ["churchReferrals"]).referrals).toBe(false);
    expect(connectionParts("member", ["churchReferrals"]).referrals).toBe(false);
    expect(connectionParts("owner", []).referrals).toBe(false);
    expect(ids(viewer("admin", { features: ["churchReferrals"] }))).toContain("connections");
    expect(ids(viewer("owner", { features: [] }))).toContain("connections");
    expect(ids(viewer("admin", { features: [] }))).not.toContain("connections");
  });
  it.each(["member", "viewer"])("shows no Ministry group to %s", (role) => {
    expect(ids(viewer(role))).toEqual([...you, ...personal]);
  });
  it("keeps Members for owners and admins: a collaborator with Settings sees Ministry details but not Members (members:write is owner/admin only)", () => {
    expect(ids(viewer("collaborator;settings=manage"))).toContain("ministry");
    expect(ids(viewer("collaborator;settings=manage"))).not.toContain("members");
    expect(openSection("members", resolveSettingsSections(viewer("member")))).toBe("profile");
  });
  it("shows the personal sections only when no ministry is open (the profile page, the ministry list)", () => {
    expect(ids(viewer("owner", { hasMinistry: false }))).toEqual([...you, ...personal]);
    expect(ids(viewer(undefined, { hasMinistry: false }))).toEqual([...you, ...personal]);
  });
  it("hides Profile while the member-profile routes are off, Connections while Social is off and Calendar until the shell says events exist", () => {
    // Profile always opens (its Personal info screen needs no community); Community profiles is a screen inside it.
    expect(ids(viewer("owner", { communities: false }))).toContain("profile");
    expect(ids(viewer("admin", { features: [] }))).not.toContain("connections");
    expect(ids(viewer("owner"))).not.toContain("calendar");
    expect(ids(settingsViewer({ role: "owner", hasMinistry: true, settings: { calendar: true } }))).toContain("calendar");
  });
  it("lists no section that has no screen (Serve directory, Recently deleted, Connected apps, Terms are not built)", () => {
    expect(settingsSectionIds).toEqual(["profile", "account", "appearance", "notifications", "calendar", "ministries", "privacy", "security", "ministry", "plan", "members", "connections", "domains", "modules", "data", "saved", "help"]);
    expect(settingsGroups).toEqual(["you", "ministry", "activity", "support"]);
  });
  it("shows Domains only to ministry staff with newsletter enabled and newsletter:delivery permission", () => {
    expect(ids(viewer("owner", { features: ["newsletter"] }))).toContain("domains");
    expect(ids(viewer("admin", { features: ["newsletter"] }))).toContain("domains");
    expect(ids(viewer("owner", { features: [] }))).not.toContain("domains");
    expect(ids(viewer("collaborator;settings=manage", { features: ["newsletter"] }))).not.toContain("domains");
    expect(ids(viewer("member", { features: ["newsletter"] }))).not.toContain("domains");
    expect(ids(viewer("viewer", { features: ["newsletter"] }))).not.toContain("domains");
    expect(openSection("domains", resolveSettingsSections(viewer("member", { features: ["newsletter"] })))).toBe("profile");
  });
  it("gives every section its own icon and keeps the groups in order", () => {
    const sections = resolveSettingsSections(viewer("owner"));
    expect(new Set(sections.map((section) => section.icon)).size).toBe(sections.length);
    const order = sections.map((section) => settingsGroups.indexOf(section.group));
    expect(order).toEqual([...order].sort((x, y) => x - y));
  });
});

describe("the Ministry and Personal views", () => {
  const sections = resolveSettingsSections(viewer("owner"));
  it("hides Your activity in the ministry view and the Ministry group in the personal view", () => {
    expect(sectionsForContext(sections, "ministry").map((section) => section.group)).not.toContain("activity");
    expect(sectionsForContext(sections, "personal").map((section) => section.group)).not.toContain("ministry");
    expect(sectionsForContext(sections, "personal").map((section) => section.id)).toEqual([...you, ...personal]);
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
    expect(notificationAreasFor({ role: "owner", features: all })).toEqual(["communities", "office", "social", "taskAssignments", "volunteers"]);
  });
  it("leaves out an area whose feature is off", () => {
    expect(notificationAreasFor({ role: "owner", features: [] })).toEqual(["taskAssignments", "volunteers"]);
  });
  it("gives nobody a Ministry admin switch and a member no area their role cannot reach", () => {
    const member = notificationAreasFor({ role: "member", features: all });
    expect(member).not.toContain("ministryAdministration");
    expect(member).toContain("communities");
    expect(notificationAreasFor({ role: undefined, features: all })).toEqual([]);
  });
});

describe("settings screens", () => {
  it("splits a section/screen key and ignores an unknown screen", () => {
    expect(splitSettingsKey("account/email")).toEqual({ section: "account", screen: "email", detail: null });
    expect(splitSettingsKey("account/nope")).toEqual({ section: "account", screen: null, detail: null });
    expect(splitSettingsKey("appearance/email")).toEqual({ section: "appearance", screen: null, detail: null });
    expect(splitSettingsKey("home")).toEqual({ section: "home", screen: null, detail: null });
    expect(splitSettingsKey("ministry/locations/abc-1")).toEqual({ section: "ministry", screen: "locations", detail: "abc-1" });
    expect(splitSettingsKey("ministry/locations/")).toEqual({ section: "ministry", screen: "locations", detail: null });
    expect(splitSettingsKey("members/member/u-1")).toEqual({ section: "members", screen: "member", detail: "u-1" });
    expect(splitSettingsKey("members/ownership")).toEqual({ section: "members", screen: "ownership", detail: null });
    expect(splitSettingsKey(null)).toEqual({ section: null, screen: null, detail: null });
    expect(splitSettingsKey("purchases")).toEqual({ section: "account", screen: "purchases", detail: null });
  });
  it("puts Purchases and receipts under Account and Community profiles under Profile", () => {
    expect(screensOf("account")).toEqual(["email", "language", "purchases"]);
    expect(screensOf("profile")).toEqual(["communities"]);
    expect(screensOf("appearance")).toEqual([]);
  });
});

it("the church profile screen is a church's only, by link and in search", () => {
  expect(screenAllowed("ministry/church", "owner", [], "church")).toBe(true);
  for (const audience of ["ministry_nonprofit", null, undefined]) expect(screenAllowed("ministry/church", "owner", [], audience)).toBe(false);
});
