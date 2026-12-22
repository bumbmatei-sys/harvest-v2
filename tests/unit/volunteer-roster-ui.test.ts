import { describe, expect, it } from "vitest";
import { can } from "../../src/lib/permissions";
import { resolveNavigation } from "../../src/lib/navigation";
import {
  activeVolunteers, addDays, assigneeName, blankShift, conflictKey, initials, memberActions, monthOf, myShift, shiftBody, shiftIssues, slotsByDay, stopDate, teamPeople,
  visibleTabs, volunteerName, weekOf, type Roster, type RosterSlot,
} from "../../src/lib/volunteer-roster-ui";

const slot = (id: string, serviceDate: string, startsAt: string, extra: Partial<RosterSlot> = {}): RosterSlot =>
  ({ id, roleId: "r1", eventId: null, title: id, serviceDate, startsAt, endsAt: startsAt, needed: 2, open: true, filled: 0, ...extra });
const empty: Roster = { roles: [], slots: [], assignments: [], requests: [], availability: [] };

describe("volunteer roster dates", () => {
  it("steps days across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("uses Monday-to-Sunday weeks", () => {
    expect(weekOf("2026-12-05")).toEqual({ from: "2026-11-30", to: "2026-12-06" });
    expect(weekOf("2026-11-30")).toEqual({ from: "2026-11-30", to: "2026-12-06" });
    expect(weekOf("2026-12-06")).toEqual({ from: "2026-11-30", to: "2026-12-06" });
  });
  it("covers a whole month, leap years included", () => {
    expect(monthOf("2026-12-17")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthOf("2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});

describe("volunteer roster grouping and names", () => {
  it("groups shifts by day in order, by start time within a day", () => {
    const days = slotsByDay([slot("b", "2026-12-06", "2026-12-06T11:00:00Z"), slot("a", "2026-12-06", "2026-12-06T09:00:00Z"), slot("c", "2026-12-01", "2026-12-01T18:00:00Z")]);
    expect(days.map((day) => [day.day, day.slots.map((item) => item.id)])).toEqual([["2026-12-01", ["c"]], ["2026-12-06", ["a", "b"]]]);
  });
  it("names members, CRM people through the directory, and nobody else", () => {
    const names = { users: { u1: "Ana Pop" }, contacts: { c1: "Ion Ionescu" } };
    const directory = [{ id: "v1", roleId: "r1", userId: null, contactId: "c1", startDate: "2026-01-01", endDate: null, note: null }];
    expect(assigneeName({ id: "a", slotId: "s", roleId: "r1", userId: "u1", volunteerId: null }, names)).toBe("Ana Pop");
    expect(assigneeName({ id: "a", slotId: "s", roleId: "r1", userId: null, volunteerId: "v1" }, names, directory)).toBe("Ion Ionescu");
    expect(assigneeName({ id: "a", slotId: "s", roleId: "r1", userId: "u9", volunteerId: null }, names)).toBeNull();
    expect(volunteerName(directory[0]!, { users: {}, contacts: {} })).toBeNull();
    expect(initials("Ana Maria Pop")).toBe("AM");
    expect(initials(null)).toBe("?");
  });
  it("keeps only volunteers still serving", () => {
    const base = { roleId: "r1", userId: "u1", contactId: null, startDate: "2026-01-01", note: null };
    const directory = [{ ...base, id: "on", endDate: null }, { ...base, id: "ends-today", endDate: "2026-12-05" }, { ...base, id: "ended", endDate: "2026-12-04" }, { ...base, id: "other", roleId: "r2", endDate: null }];
    expect(activeVolunteers(directory, "r1", "2026-12-05").map((item) => item.id)).toEqual(["on", "ends-today"]);
  });
  it("counts each person once and never a service stopped before it started", () => {
    const base = { roleId: "r1", contactId: null, startDate: "2026-12-05", note: null };
    const directory = [{ ...base, id: "a", userId: "u1", endDate: null }, { ...base, id: "again", userId: "u1", endDate: null }, { ...base, id: "never", userId: "u2", endDate: "2026-12-04" },
      { ...base, id: "later", userId: "u3", startDate: "2026-12-09", endDate: "2026-12-08" }, { ...base, id: "crm", userId: null, contactId: "c1", endDate: null }];
    expect(teamPeople(directory, "r1", "2026-12-05").map((item) => item.userId ?? item.contactId)).toEqual(["u1", "c1"]);
    expect(stopDate("2026-01-01", "2026-12-05")).toBe("2026-12-04");
    expect(stopDate("2026-12-05", "2026-12-05")).toBe("2026-12-04");
    expect(stopDate("2026-12-09", "2026-12-05")).toBe("2026-12-08");
  });
});

describe("volunteer roster member actions", () => {
  const shift = slot("s1", "2026-12-06", "2026-12-06T09:00:00Z");
  it("offers sign-up only on an open shift with room", () => {
    expect(memberActions({ ...empty, slots: [shift] }, shift, "me").signup).toBe(true);
    expect(memberActions(empty, { ...shift, open: false }, "me").signup).toBe(false);
    expect(memberActions(empty, { ...shift, filled: 2 }, "me").signup).toBe(false);
  });
  it("offers can't serve and swap on the viewer's own place, and withdraw once a request is pending", () => {
    const assigned: Roster = { ...empty, assignments: [{ id: "a1", slotId: "s1", roleId: "r1", userId: "me", volunteerId: null }] };
    expect(memberActions(assigned, shift, "me")).toMatchObject({ signup: false, decline: true, swap: true, withdraw: null });
    const pending: Roster = { ...assigned, requests: [{ id: "q1", slotId: "s1", userId: "me", replacementUserId: "u2", kind: "swap", state: "pending", replacementAcceptedAt: null, createdAt: "2026-12-01T00:00:00Z" }] };
    const actions = memberActions(pending, shift, "me");
    expect(actions.decline).toBe(false);
    expect(actions.withdraw?.id).toBe("q1");
    expect(myShift(pending, "s1", "u2").toAnswer?.id).toBe("q1");
    expect(myShift({ ...pending, requests: [{ ...pending.requests[0]!, replacementAcceptedAt: "2026-12-02T00:00:00Z" }] }, "s1", "u2").toAnswer).toBeNull();
  });
  it("maps conflict codes and hides Requests from non-staff", () => {
    expect(conflictKey("full")).toBe("full");
    expect(conflictKey("something_else")).toBe("conflict");
    expect(visibleTabs(true)).toEqual(["rota", "teams", "requests", "availability"]);
    expect(visibleTabs(false)).toEqual(["rota", "teams", "availability"]);
  });
});

describe("volunteer shift form", () => {
  const zone = "Europe/Bucharest";
  it("turns the ministry's wall clock into instants", () => {
    const draft = { ...blankShift("r1", "2026-12-06"), title: " Welcome team " };
    expect(shiftBody(draft, zone)).toEqual({ action: "slot", roleId: "r1", title: "Welcome team", startsAt: "2026-12-06T07:00:00.000Z", endsAt: "2026-12-06T09:00:00.000Z", needed: 1, open: false, eventId: null });
  });
  it("lists every problem and sends nothing while there are any", () => {
    const draft = { ...blankShift("", "2026-12-06"), endsAt: "2026-12-06T08:00", needed: "0" };
    expect(shiftIssues(draft, zone)).toEqual(["title", "role", "order", "needed"]);
    expect(shiftBody(draft, zone)).toBeNull();
    expect(shiftIssues({ ...draft, title: "x".repeat(121), roleId: "r1", startsAt: "", endsAt: "2026-12-06T10:00", needed: "501" }, zone)).toEqual(["title", "start", "needed"]);
  });
});

describe("volunteers navigation and access", () => {
  const visible = (role: string) => resolveNavigation({ tenantId: "t", role, audience: "church", pathname: "/workspaces/t" }).flatMap((group) => group.items).some((item) => item.id === "volunteers");
  it("shows Volunteers only to the people who assign others to serve", () => {
    expect(visible("owner")).toBe(true);
    expect(visible("collaborator;volunteers=manage")).toBe(true);
    expect(visible("member")).toBe(false);
    expect(visible("collaborator;volunteers=view")).toBe(false);
    expect(visible("viewer")).toBe(false);
    expect(visible("collaborator;crm=manage")).toBe(false);
  });
  it("lets only staff and a volunteers manager manage", () => {
    expect(can("admin", "volunteers:manage")).toBe(true);
    expect(can("member", "volunteers:manage")).toBe(false);
    expect(can("collaborator;volunteers=manage", "volunteers:manage")).toBe(true);
    expect(can("collaborator;volunteers=view", "volunteers:manage")).toBe(false);
  });
});
