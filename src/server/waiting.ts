import { and, desc, eq, gt, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { workspaceInvitations } from "../db/schema";
import type { SentInvitation } from "../lib/inquiries";
import type { WaitingRow } from "../lib/waiting";
import { syntheticReferralsEnabled } from "./church-referral-mode";
import { listReferrals } from "./church-referrals";
import { followUpContactNames } from "./follow-up-cases";
import { ministerDirectoryEnabled } from "./minister-profile";
import { AccessError } from "./permissions";
import { listPendingServing } from "./serving";
import { withTenant } from "./tenancy";

/** A kind the reader may not see contributes nothing; anything else that goes wrong is an error. */
const allowed = async (read: () => Promise<WaitingRow[]>) => read().catch((error: unknown) => {
  if (error instanceof AccessError && (error.status === 403 || error.status === 404)) return [];
  throw error;
});

/**
 * Everything waiting for an answer that this reader may already see, newest first. Each kind is read through its own list's permission, so the page
 * shows nothing a person could not see where the thing lives. A declined or expired one is no longer waiting.
 */
export async function listWaiting(db: Database, userId: string, tenantId: string): Promise<WaitingRow[]> {
  const root = `/workspaces/${tenantId}`;
  const serving = () => listPendingServing(db, userId, tenantId).then((rows) => rows.map((row) => ({ id: row.id, kind: "serving" as const, name: row.name, about: row.team,
    since: row.since, href: `${root}/volunteers?tab=teams&team=${row.roleId}` })));
  const ministers = () => withTenant(db, userId, tenantId, "contacts:read", async (tx, tenant) => {
    // Only an owner or admin of a verified church is answered; anyone else gets nothing.
    const sent = (await tx.execute<{ v: SentInvitation[] | null }>(sql`select public.inquiry_invitations(${tenant}::uuid) as v`)).rows[0].v ?? [];
    return sent.filter((row) => row.status === "sent").map((row) => ({ id: row.id, kind: "invitation" as const, name: row.name, about: row.role,
      since: new Date(row.createdAt).toISOString(), href: `${root}/ministers/${row.ministerId}` }));
  });
  const questions = async () => {
    const waiting = await withTenant(db, userId, tenantId, "followup:work", async (tx, tenant) =>
      (await tx.execute<{ v: { id: string; caseId: string; contactId: string; title: string; createdAt: string }[] }>(sql`select public.followup_offers_waiting(${tenant}::uuid) as v`)).rows[0].v);
    const names = await followUpContactNames(db, userId, tenantId, waiting.map((row) => row.contactId));
    return waiting.map((row) => ({ id: row.id, kind: "question" as const, name: names.get(row.contactId) ?? null, about: row.title,
      since: new Date(row.createdAt).toISOString(), href: `${root}/connect/follow-up/${row.caseId}` }));
  };
  const referrals = () => listReferrals(db, userId, tenantId, "outbox").then((page) => page.items.filter((row) => row.state === "sent" && new Date(row.expiresAt) > new Date())
    .map((row) => ({ id: row.id, kind: "referral" as const, name: row.counterpartName, about: "", since: new Date(row.sentAt).toISOString(), href: `${root}/connect/referrals/${row.id}` })));
  const team = () => withTenant(db, userId, tenantId, "members:write", async (tx, tenant) =>
    (await tx.select({ id: workspaceInvitations.id, email: workspaceInvitations.email, role: workspaceInvitations.role, createdAt: workspaceInvitations.createdAt }).from(workspaceInvitations)
      .where(and(eq(workspaceInvitations.tenantId, tenant), eq(workspaceInvitations.status, "pending"), gt(workspaceInvitations.expiresAt, new Date())))
      .orderBy(desc(workspaceInvitations.createdAt)).limit(200))
      .map((row) => ({ id: row.id, kind: "team" as const, name: row.email, about: row.role, since: row.createdAt.toISOString(), href: `${root}/home?settings=members/invitations` })));
  const found = await Promise.all([allowed(serving), ministerDirectoryEnabled() ? allowed(ministers) : [], allowed(questions),
    syntheticReferralsEnabled() ? allowed(referrals) : [], allowed(team)]);
  return found.flat().sort((a, b) => b.since.localeCompare(a.since) || a.id.localeCompare(b.id));
}
