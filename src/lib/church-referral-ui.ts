import { defineStatusTones } from "./status-tone";
import type { MemberAccess } from "./member-access-ui";

/**
 * HC-18 church referral screens: the shapes the referral routes return and the pure rules the screens show. Presentation only: every read and change
 * goes through `/api/workspaces/{tenantId}/church-referrals` and the database functions decide who may send, read, decide, withdraw or report.
 */
export type ReferralState = "sent" | "accepted" | "declined" | "withdrawn" | "expired";
export type ReferralStatus = {
  id: string; state: ReferralState; version: number; sentAt: string; expiresAt: string; decidedAt: string | null; acceptedAt: string | null; responsibleTenant: string;
};
/**
 * A listed referral: lifecycle metadata and the other church's current published public name (the sending church in the inbox, the receiving church in
 * the sent list), or null when that church has no published public name. Never any detail of the person.
 */
export type ReferralListItem = ReferralStatus & { counterpartName: string | null };
export type ReferralPage = { items: ReferralListItem[]; next: { before: string; id: string } | null };
export type ReferralDestination = { tenantId: string; name: string };
export type ReferralNotice = { version: string; locale: string; wording: string; details: string };
export type ReferralInvite = {
  invite: { id: string; token: string }; sendingName: string; receivingName: string; receivingTenant: string; expiresAt: string; notice: ReferralNotice;
};
export type ContactKind = "email" | "phone";
export type ReferralPayload = { firstName: string; contact: { kind: ContactKind; value: string }; note?: string };
/** The liaison's projection of one referral: lifecycle metadata, the sending church's shown name and the consented details. */
export type ReferralDetail = ReferralListItem & { sendingName: string; payload: ReferralPayload };

export const referralTone = defineStatusTones({ sent: "warning", accepted: "success", declined: "neutral", withdrawn: "danger", expired: "pending" });
/** Short, stable reference for a referral. The id is random, so it reveals nothing. */
export const referralReference = (id: string) => id.replace(/-/g, "").slice(0, 8).toUpperCase();

/** The church name to show: its published public name, or the neutral label when it has none published. */
export const churchLabel = (name: string | null | undefined, neutral: string) => name?.trim() || neutral;

/** The receiving church opens only pending and accepted referrals (founder data-minimisation decision, 10 Dec 2026). */
export const recipientCanOpen = (state: ReferralState) => state === "sent" || state === "accepted";
/** Accept, decline and withdraw apply only to a pending referral. */
export const isPending = (state: ReferralState) => state === "sent";
/** The receiving church can report spam on any referral it still lists, except a withdrawn or expired one (the server's rule). */
export const recipientCanReport = (state: ReferralState) => state === "sent" || state === "accepted" || state === "declined";

/** The disclosed fields in the order the consent records them: first name, the one contact, then the note when there is one. */
export function consentFields(payload: ReferralPayload): ("firstName" | ContactKind | "note")[] {
  return ["firstName", payload.contact.kind, ...(payload.note ? ["note" as const] : [])];
}

/** The versioned wording with the shown church names and the chosen contact filled in. The template is the server's; only the placeholders change. */
export function fillWording(wording: string, { sendingName, receivingName, contact }: { sendingName: string; receivingName: string; contact: string }) {
  return wording.replace("[Sending church]", sendingName).replace("[Receiving church]", receivingName).replace("[email or phone]", contact);
}

/** The latest day that is already "today" somewhere (UTC+14). The send request does not name the sending ministry, so the server refuses only days no
 * ministry has reached; the screen offers no day after the ministry's own today. */
export const latestToday = (now = new Date()) => new Date(now.getTime() + 14 * 3_600_000).toISOString().slice(0, 10);

/** The trimmed payload to send, or null while a required part is missing. A blank note is left out. */
export function referralPayload(form: { firstName: string; kind: ContactKind; contact: string; note: string }): ReferralPayload | null {
  const firstName = form.firstName.trim(), value = form.contact.trim(), note = form.note.trim();
  if (!firstName || !value) return null;
  return { firstName, contact: { kind: form.kind, value }, ...(note ? { note } : {}) };
}

/**
 * Who can be chosen as a liaison: the server accepts owners, admins, members and collaborators with Connect manage access (access_role for the Connect
 * area). Viewers, guests and collaborators without that access are left out rather than refused on Save.
 */
export function liaisonCandidates(members: readonly MemberAccess[]): MemberAccess[] {
  return members.filter((member) => liaisonEligibleRoles.has(connectRole(member)));
}
const liaisonEligibleRoles = new Set(["owner", "admin", "member"]);
/** The member's role for the Connect area as the server's access_role reads it: a collaborator's Connect grant (manage = admin, view = viewer, none = guest). */
function connectRole(member: Pick<MemberAccess, "role" | "grants">): string {
  if (member.role !== "collaborator") return member.role;
  const level = member.grants.connect;
  return level === "manage" ? "admin" : level ? "viewer" : "guest";
}
