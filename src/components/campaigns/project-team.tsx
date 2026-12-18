"use client";
import { TeamsView } from "@/components/volunteers/teams";
import type { RosterContext } from "@/components/volunteers/volunteers-screen";
import type { Roster, RosterVolunteer } from "@/lib/volunteer-roster-ui";

export type ProjectTeamData = { departments: { key: string; name: string; people: { userId: string; name: string; leader: boolean }[] }[]; today: string; timeZone: string; tenantId: string; me: string };

/**
 * The project's Team tab: the Volunteers teams view (`TeamsView`) with only this project's departments as its teams and the people the campaign team
 * placed in them. Read-only here (`manage` off, no roster writes); changing the team stays with the campaign team API's owners and admins.
 */
export function ProjectTeam({ data }: { data: ProjectTeamData }) {
  const roles = data.departments.map((department) => ({ id: department.key, name: department.name, description: "", department: department.key, archived: false }));
  const volunteers: RosterVolunteer[] = data.departments.flatMap((department) => department.people.map((person) => ({ id: `${department.key}:${person.userId}`, roleId: department.key, userId: person.userId, contactId: null, startDate: "1970-01-01", endDate: null, note: null })));
  const roster: Roster = { roles, slots: [], assignments: [], requests: [], availability: [], volunteers };
  const users: Record<string, string> = {};
  for (const department of data.departments) for (const person of department.people) if (person.name) users[person.userId] = person.name;
  const context: RosterContext = { roster, names: { users, contacts: {} }, me: data.me, manage: false, people: false, timeZone: data.timeZone, today: data.today, tenantId: data.tenantId, act: async () => false };
  return <TeamsView context={context} />;
}
