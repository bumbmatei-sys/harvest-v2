import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// New migrations must ask public.access_role for a role instead of testing role_id, so grants keep flowing into row-level security.
/** Files read and accepted by name: each only compares a `role_id` that is not a member's role. */
const otherRoleIds: Record<string, string> = {
  // volunteer_roles.id, a volunteer team: the reminder by a team's leader and the open shifts of an invited team. Who may act is unchanged.
  "0375_volunteer_shifts.sql": "volunteer team ids",
};
describe("access_role source guard", () => {
  it("no migration after 0113 tests role_id inline", () => {
    const offenders = readdirSync("drizzle").filter((f) => /^\d{4}_.*\.sql$/.test(f) && Number(f.slice(0, 4)) > 113 && !(f in otherRoleIds))
      .filter((f) => /role_id\s*(IN|=|<>)|bio_role_can\(|newsletter_capability\(role_id/i.test(readFileSync(`drizzle/${f}`, "utf8")) && !/access_role/.test(readFileSync(`drizzle/${f}`, "utf8")));
    expect(offenders).toEqual([]);
  });
});
