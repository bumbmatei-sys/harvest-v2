/** A service's team as the page shows it, shaped from the volunteer roster (owners and admins read it). */
export type TeamPerson = { key: string; name: string; assign: { userId: string } | { volunteerId: string } };
export type ServiceTeam = {
  teams: { id: string; name: string; people: TeamPerson[] }[];
  slots: { id: string; roleId: string; role: string; title: string; startsAt: string; endsAt: string; needed: number;
    /** `asked` and `confirmed` are people who can answer; `listed` is someone with no account; `cannot` has asked not to serve. */
    people: { assignmentId: string; key: string; name: string; state: "asked" | "confirmed" | "cannot" | "listed" }[] }[];
  /** Who Share with the team would reach, the planner left out: a notice, only under Serving, or not at all (no account). */
  reach: { notice: string[]; serving: string[]; none: string[] };
};

type Roster = {
  roles: { id: string; name: string; archived: boolean; campaignId: string | null }[];
  slots: { id: string; serviceId: string | null; roleId: string; title: string; startsAt: Date; endsAt: Date; needed: number }[];
  assignments: { id: string; slotId: string; userId: string | null; volunteerId: string | null; confirmedAt: Date | null; displayName: string | null }[];
  requests: { slotId: string; userId: string; state: string }[];
  volunteers?: { id: string; roleId: string; userId: string | null; contactId: string | null; invited: boolean; startDate: string; endDate: string | null; displayName: string | null }[];
};

export function serviceTeam(roster: Roster, serviceId: string, date: string, me: string, members: readonly string[]): ServiceTeam {
  const current = (roster.volunteers ?? []).filter((person) => person.startDate <= date && (!person.endDate || person.endDate >= date));
  // A member is asked by their account; anyone else by their record on the team.
  const key = (person: { id: string; userId: string | null; invited: boolean }) => person.userId && !person.invited ? `u:${person.userId}` : `v:${person.id}`;
  const teams = roster.roles.filter((role) => !role.archived && !role.campaignId).map((role) => ({ id: role.id, name: role.name,
    people: current.filter((person) => person.roleId === role.id).map((person): TeamPerson => ({ key: key(person), name: person.displayName ?? "", assign: person.userId && !person.invited ? { userId: person.userId } : { volunteerId: person.id } })) }));
  const slots = roster.slots.filter((slot) => slot.serviceId === serviceId).map((slot) => ({ id: slot.id, roleId: slot.roleId,
    role: roster.roles.find((role) => role.id === slot.roleId)?.name ?? "", title: slot.title, startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(), needed: slot.needed,
    people: roster.assignments.filter((item) => item.slotId === slot.id).map((item) => {
      const record = current.find((person) => person.id === item.volunteerId);
      const account = item.userId ?? (record?.invited ? record.userId : null);
      const cannot = Boolean(item.userId && roster.requests.some((request) => request.slotId === slot.id && request.userId === item.userId && request.state === "pending"));
      return { assignmentId: item.id, key: item.userId ? `u:${item.userId}` : `v:${item.volunteerId}`, name: item.displayName ?? "",
        state: cannot ? "cannot" as const : item.confirmedAt ? "confirmed" as const : account ? "asked" as const : "listed" as const };
    }) }));
  const reach: ServiceTeam["reach"] = { notice: [], serving: [], none: [] }, seen = new Set<string>();
  for (const item of roster.assignments.filter((one) => slots.some((slot) => slot.id === one.slotId))) {
    const record = (roster.volunteers ?? []).find((person) => person.id === item.volunteerId);
    const account = item.userId ?? (record?.invited ? record.userId : null), who = account ?? record?.contactId ?? item.id;
    if (account === me || seen.has(who)) continue;
    seen.add(who);
    reach[!account ? "none" : members.includes(account) ? "notice" : "serving"].push(item.displayName ?? "");
  }
  for (const names of Object.values(reach)) names.sort((a, b) => a.localeCompare(b));
  return { teams, slots, reach };
}
