// Settings > Members: the pure parts of the screen (filtering, the grant payload, invitation state). Data comes from the existing access and invitation
// routes (`src/server/access.ts`); this file only shapes it for the screen and never decides what a person may do (the database functions do).
import { accessAreaParent, accessAreas, type AccessArea, type AccessGrants, type AccessLevel } from "./access-areas";

export type MemberAccess = { userId: string; role: string; canManageAdmins: boolean; name: string | null; email: string; grants: AccessGrants };
export type Invitation = { id: string; email: string; role: string; canManageAdmins: boolean; grants?: AccessGrants; status: "pending" | "accepted" | "revoked" | "declined"; expiresAt: string };
/** Roles the screen offers. Owner is never chosen here (ownership transfer has its own flow); guest is a shared-items role, not offered for a new choice. */
export const assignableRoles = ["admin", "member", "viewer", "collaborator"] as const;
export type AssignableRole = typeof assignableRoles[number];
export const roleFilters = ["all", "owner", "admin", "member", "collaborator", "viewer"] as const;
export type RoleFilter = typeof roleFilters[number];
export type GrantChoice = AccessLevel | "none";

/** The areas in display order, a sub-grant (Tasks) straight after its parent area (Office). */
export function areaRows(): { area: AccessArea; parent?: AccessArea }[] {
  const top = accessAreas.filter((area) => !accessAreaParent[area]);
  return top.flatMap((area) => [{ area }, ...accessAreas.filter((child) => accessAreaParent[child] === area).map((child) => ({ area: child, parent: area }))]);
}

/** Grants only travel with the collaborator role; every other role sends none (its access is the role's own). */
export function grantsPayload(role: string, grants: AccessGrants): AccessGrants {
  if (role !== "collaborator") return {};
  return Object.fromEntries(accessAreas.filter((area) => grants[area]).map((area) => [area, grants[area]])) as AccessGrants;
}
export function setGrant(grants: AccessGrants, area: AccessArea, choice: GrantChoice): AccessGrants {
  const next = { ...grants };
  if (choice === "none") delete next[area]; else next[area] = choice;
  return next;
}
export function featureCount(member: Pick<MemberAccess, "role" | "grants">): number | null {
  return member.role === "collaborator" ? accessAreas.filter((area) => member.grants[area]).length : null;
}

/** Owners first, then admins, members, collaborators, viewers and guests; by name (or email) inside a role. */
const roleOrder = ["owner", "admin", "member", "collaborator", "viewer", "guest"];
export function sortMembers(members: readonly MemberAccess[]): MemberAccess[] {
  const rank = (role: string) => { const index = roleOrder.indexOf(role); return index < 0 ? roleOrder.length : index; };
  return [...members].sort((a, b) => rank(a.role) - rank(b.role) || (a.name ?? a.email).localeCompare(b.name ?? b.email));
}
export function filterMembers(members: readonly MemberAccess[], query: string, role: RoleFilter): MemberAccess[] {
  const needle = query.trim().toLowerCase();
  return members.filter((member) => (role === "all" || member.role === role) && (!needle || (member.name ?? "").toLowerCase().includes(needle) || member.email.toLowerCase().includes(needle)));
}

/** Open invitations only (accepted ones are members now, revoked ones are gone); an open one past its date shows as expired. */
export function openInvitations(invitations: readonly Invitation[], now: Date): (Invitation & { expired: boolean })[] {
  return invitations.filter((invitation) => invitation.status === "pending").map((invitation) => ({ ...invitation, expired: new Date(invitation.expiresAt).getTime() <= now.getTime() }));
}

/** People who said no and were not asked again since (the list is newest first). */
export function declinedInvitations(invitations: readonly Invitation[]): Invitation[] {
  const seen = new Set<string>();
  return invitations.filter((invitation) => { const first = !seen.has(invitation.email); seen.add(invitation.email); return first && invitation.status === "declined"; });
}

/**
 * The one-time accept link the invitation route returns as `acceptUrl` (#448), resolved against the app's own address. The Copy link action renders
 * only for an http(s) link on the app's own origin (`origin`, the page's); anything else (no link, another site, another scheme) gives null.
 */
export function inviteLink(response: unknown, origin: string): string | null {
  if (typeof response !== "object" || response === null || !origin) return null;
  const link = (response as { acceptUrl?: unknown }).acceptUrl;
  if (typeof link !== "string" || !link) return null;
  try {
    const url = new URL(link, origin);
    return /^https?:$/.test(url.protocol) && url.origin === new URL(origin).origin ? url.href : null;
  } catch { return null; }
}
