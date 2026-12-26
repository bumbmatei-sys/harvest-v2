import { describe, expect, it } from "vitest";
import { roleAllows, staffRoles, toStaffRole } from "../../src/lib/staff-roles";

describe("Harvest staff roles", () => {
  it("gives each role only what the decision says", () => {
    expect(staffRoles.map(role => [role, roleAllows(role, "answer"), roleAllows(role, "publish"), roleAllows(role, "team")])).toEqual([
      ["owner", true, true, true], ["admin", true, true, false], ["helper", true, false, false],
    ]);
    expect(roleAllows(null, "answer")).toBe(false);
  });
  it("reads the old reviewer as Helper and anything unknown as no role", () => {
    expect([toStaffRole("reviewer"), toStaffRole("admin"), toStaffRole("owner"), toStaffRole("boss"), toStaffRole(null)]).toEqual(["helper", "admin", "owner", null, null]);
  });
});
