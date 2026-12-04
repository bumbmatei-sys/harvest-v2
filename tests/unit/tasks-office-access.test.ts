import { describe, expect, it } from "vitest";
import { accessAreaParent, accessAreas, everyPermission, hasFeatureGrant, permissionArea, roleToken, type AccessGrants, type AccessLevel } from "../../src/lib/access-areas";
import { can } from "../../src/lib/permissions";
import { resolveModeNavigation } from "../../src/lib/navigation";
import { featureAccessFor } from "../../src/server/feature-access";

// Tasks moved from the CRM area to Office's Tasks sub-grant (founder decision, 4 Dec; migration 0193 copies crm=<level> to tasks=<level>).
// These tests pin the mapping: nobody gains or loses task access, an Office grant alone gives no tasks, and the Tasks grant opens nothing else.
const taskPermissions = ["tasks:read", "tasks:write"] as const;
const levels: (AccessLevel | undefined)[] = [undefined, "view", "manage"];
/** The rule before 0193: tasks followed the CRM grant (view reads, manage writes). */
const before = (crm: AccessLevel | undefined) => ({ "tasks:read": crm === "view" || crm === "manage", "tasks:write": crm === "manage" });
/** What 0193 does to a collaborator's grants. */
const migrate = (grants: AccessGrants): AccessGrants => (grants.crm ? { ...grants, tasks: grants.crm } : grants);

describe("Tasks under Office: grant mapping", () => {
  it("places Tasks under Office as a sub-grant, with both task permissions on it", () => {
    expect(accessAreas).toContain("tasks");
    expect(accessAreas.at(-1)).toBe("tasks"); // appended: existing role tokens keep their text
    expect(accessAreaParent.tasks).toBe("office");
    for (const permission of taskPermissions) expect(permissionArea[permission]).toBe("tasks");
    expect(featureAccessFor("tasks:read")).toEqual({ key: "tasks", level: "view" });
    expect(featureAccessFor("tasks:write")).toEqual({ key: "tasks", level: "manage" });
  });
  it("copies crm=view to tasks=view and crm=manage to tasks=manage: no task access gained or lost, with any other areas held", () => {
    const others: AccessGrants[] = [{}, { office: "view" }, { office: "manage" }, { social: "manage" }, { office: "manage", campaigns: "view", volunteers: "manage" }];
    for (const crm of levels) for (const extra of others) {
      const grants = { ...extra, ...(crm ? { crm } : {}) }, token = roleToken("collaborator", migrate(grants));
      for (const permission of taskPermissions) expect(can(token, permission), `${token} ${permission}`).toBe(before(crm)[permission]);
    }
  });
  it("leaves every other capability exactly as it was: the Tasks grant widens no Office feature and nothing else", () => {
    const others = everyPermission.filter((permission) => !(taskPermissions as readonly string[]).includes(permission));
    for (const area of accessAreas.filter((item) => item !== "tasks")) for (const level of ["view", "manage"] as const) for (const tasks of levels) {
      const plain = roleToken("collaborator", { [area]: level }), withTasks = roleToken("collaborator", { [area]: level, ...(tasks ? { tasks } : {}) });
      for (const permission of others) expect(can(withTasks, permission), `${withTasks} ${permission}`).toBe(can(plain, permission));
    }
    // The Tasks grant alone opens tasks and nothing else (workspace:read is open to every role).
    for (const level of ["view", "manage"] as const) for (const permission of others) {
      expect(can(roleToken("collaborator", { tasks: level }), permission), `${level} ${permission}`).toBe(permission === "workspace:read");
    }
  });
  it("gives no task access through Office alone (mail, calendar, files and docs stay where they were)", () => {
    for (const level of ["view", "manage"] as const) {
      const office = roleToken("collaborator", { office: level });
      for (const permission of taskPermissions) expect(can(office, permission), `${office} ${permission}`).toBe(false);
      expect(hasFeatureGrant(office, "tasks", "view")).toBe(false);
    }
    expect(can(roleToken("collaborator", { office: "manage" }), "office:mail")).toBe(true);
    expect(can(roleToken("collaborator", { tasks: "manage" }), "office:mail")).toBe(false);
    expect(can(roleToken("collaborator", { tasks: "manage" }), "docs:read")).toBe(false);
  });
  it("keeps owners, admins, members, viewers and guests unchanged", () => {
    expect(["owner", "admin", "member", "viewer", "guest", "campaign_guest"].map((role) => [can(role, "tasks:read"), can(role, "tasks:write")]))
      .toEqual([[true, true], [true, true], [true, true], [true, false], [false, false], [false, false]]);
    for (const role of ["owner", "admin", "member", "viewer"]) expect(hasFeatureGrant(role, "tasks", "view"), role).toBe(true);
  });
  it("shows the Tasks navigation entry by the Tasks grant, not by CRM or Office", () => {
    const visible = (role: string) => resolveModeNavigation({ tenantId: "t", role, pathname: "/", mode: "operations", features: ["office"] }).groups.flatMap((group) => group.items.map((item) => item.id));
    expect(visible(roleToken("collaborator", { tasks: "view" }))).toContain("tasks");
    expect(visible(roleToken("collaborator", { crm: "manage", tasks: "manage" }))).toContain("tasks");
    expect(visible(roleToken("collaborator", { crm: "manage" }))).not.toContain("tasks");
    expect(visible(roleToken("collaborator", { office: "manage" }))).not.toContain("tasks");
    expect(visible("member")).toContain("tasks");
  });
});
