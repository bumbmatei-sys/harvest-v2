import { expect, it } from "vitest";
import { serviceTeam } from "../../src/lib/service-team";

const at = new Date("2027-05-02T09:00:00Z");
const record = (id: string, userId: string | null, contactId: string | null, invited: boolean) => ({ id, roleId: "r", userId, contactId, invited, startDate: "2027-01-01", endDate: null, displayName: id });
const held = (id: string, slotId: string, userId: string | null, volunteerId: string | null, displayName: string) => ({ id, slotId, userId, volunteerId, confirmedAt: null, displayName });

it("says who a share reaches: a member gets a notice, an account sees it under Serving, nobody else hears; never the planner, never twice", () => {
  const slot = (id: string) => ({ id, serviceId: "s", roleId: "r", title: "Sunday", startsAt: at, endsAt: at, needed: 9 });
  const team = serviceTeam({
    roles: [{ id: "r", name: "Worship", archived: false, campaignId: null }], slots: [slot("a"), slot("b"), { ...slot("c"), serviceId: "other" }], requests: [],
    volunteers: [record("Member", "m", null, false), record("Outside", "o", null, true), record("Listed", null, "c1", false)],
    assignments: [held("1", "a", "m", null, "Member"), held("2", "b", "m", null, "Member"), held("3", "a", "o", null, "Outside"), held("4", "a", null, "Listed", "Listed"),
      held("5", "a", "me", null, "Me"), held("6", "c", "x", null, "Elsewhere")],
  }, "s", "2027-05-02", "me", ["m", "me"]);
  expect(team.reach).toEqual({ notice: ["Member"], serving: ["Outside"], none: ["Listed"] });
});
