import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../../db/client";
import { message } from "../../i18n/messages";
import { staffRoles, type StaffRole } from "../../lib/staff-roles";
import { AccessError } from "../permissions";
import { withUser } from "../tenancy";
import { staffSession } from "./staff-session";

// The Harvest team: who is on it, invitations by copyable link (no email), roles, removal and resetting a second check. Every rule is the database's
// (drizzle/0423): owners only with a fresh check, never oneself, always one owner. Callers run these inside the verified session (`staffSession`).
export type TeamMember = { userId: string; name: string; email: string; role: StaffRole; since: string; protected: boolean; signedIn: string | null };
export type TeamInvitation = { id: string; email: string; role: StaffRole; expiresAt: string };

const invalid = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"));
const notFound = () => new AccessError(404, message("Errors.workspaceUnavailable"));
/** A link's token and the only form of it that is stored. */
export const newLinkToken = () => { const token = randomBytes(32).toString("base64url"); return { token, hash: linkHash(token) }; };
export const linkHash = (token: string) => createHash("sha256").update(token).digest("hex");

const one = <T>(db: Database, user: string, query: ReturnType<typeof sql>) => withUser(db, user, async (tx: Transaction) => (await tx.execute<{ r: T }>(query)).rows[0]!.r);
const role = z.enum(staffRoles);
const member = z.string().min(1).max(200);

export const teamList = (db: Database, user: string) => one<{ members: TeamMember[]; invitations: TeamInvitation[] }>(db, user, sql`select public.platform_team_list() as r`);

export async function teamInvite(db: Database, user: string, raw: unknown) {
  const body = z.object({ email: z.email().max(320), role }).strict().safeParse(raw);
  if (!body.success) throw invalid();
  const { token, hash } = newLinkToken();
  const id = await one<string>(db, user, sql`select public.platform_team_invite(${body.data.email}, ${body.data.role}, ${hash}) as r`);
  return { id, path: `/platform/join?invite=${token}` };
}
export async function teamRevokeInvitation(db: Database, user: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw invalid();
  if (!(await one<boolean>(db, user, sql`select public.platform_team_invitation_revoke(${id}::uuid) as r`))) throw notFound();
  return { revoked: true };
}
export async function teamSetRole(db: Database, user: string, target: string, raw: unknown) {
  const body = z.object({ role }).strict().safeParse(raw);
  if (!body.success || !member.safeParse(target).success) throw invalid();
  return { changed: await one<boolean>(db, user, sql`select public.platform_team_role(${target}, ${body.data.role}) as r`) };
}
export async function teamRemove(db: Database, user: string, target: string) {
  if (!member.safeParse(target).success) throw invalid();
  if (!(await one<boolean>(db, user, sql`select public.platform_team_remove(${target}) as r`))) throw notFound();
  return { removed: true };
}
/** Takes the member's second check away and returns the one-time link they set up again with. */
export async function teamReset(db: Database, user: string, target: string) {
  if (!member.safeParse(target).success) throw invalid();
  const { token, hash } = newLinkToken();
  if (!(await one<boolean>(db, user, sql`select public.platform_team_reset(${target}, ${hash}) as r`))) throw notFound();
  return { path: `/platform/check?setup=${token}` };
}
/** The invited person, signed in. Every refusal is the same neutral 404. */
export async function teamAccept(db: Database, me: { userId: string; sessionId: string }, token: string) {
  if (!token || token.length > 100) throw notFound();
  const joined = await staffSession.run(me.sessionId, () => one<StaffRole | null>(db, me.userId, sql`select public.platform_team_accept(${linkHash(token)}) as r`));
  if (!joined) throw notFound();
  return { role: joined };
}
