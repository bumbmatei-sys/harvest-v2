// Harvest staff roles (docs/decisions/2026-12-25-harvest-team-area.md). Pure, so pages, client views and the server read the same rule.
export const staffRoles = ["owner", "admin", "helper"] as const;
export type StaffRole = (typeof staffRoles)[number];
/** answer: look at reviews and answer; publish: hide, restore and publish; team: manage the team itself. */
export type StaffNeed = "answer" | "publish" | "team";
export const roleAllows = (role: StaffRole | null | undefined, need: StaffNeed): boolean =>
  role === "owner" || (role === "admin" && need !== "team") || (role === "helper" && need === "answer");
/** The stored value as a role. The first rows say `reviewer`, which is today's Helper; anything unknown is no role at all. */
export const toStaffRole = (stored: string | null | undefined): StaffRole | null =>
  stored === "reviewer" ? "helper" : (staffRoles as readonly string[]).includes(stored ?? "") ? stored as StaffRole : null;
