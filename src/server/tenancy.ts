import { e2eReason } from "./e2e-diagnostics";
import { message } from "../i18n/messages";
import { and, eq, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { workspaceMemberAccess, workspaceMembers } from "../db/schema";
import { effectiveRoleFor, roleToken, type AccessGrants } from "../lib/access-areas";
import { canAccessFeature, featureAccessFor } from "./feature-access";
import { AccessError, requirePermission, type Permission } from "./permissions";
import { staffSession } from "./platform/staff-session";

// Explicit columns: withTenant also runs against databases mid-upgrade, before can_manage_admins exists.
const member = { tenantId: workspaceMembers.tenantId, userId: workspaceMembers.userId, roleId: workspaceMembers.roleId };
// userId must come from Better Auth's verified server session, never request data.
export async function withUser<T>(db: Database, userId: string, run: (tx: Transaction) => Promise<T>) {
  if (!userId) throw new AccessError(401, message("Errors.signInToContinue"));
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    // Staff requests also name their session, which the staff functions check the second check against.
    const session = staffSession.getStore();
    if (session) await tx.execute(sql`select set_config('app.session_id', ${session}, true)`);
    return run(tx);
  });
}
const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A fan-out over a person's ministries leaves a closing one out, rather than failing for all the others. */
export const isMinistryClosing = (error: unknown) => error instanceof AccessError && (error.details as { code?: unknown } | undefined)?.code === "MINISTRY_CLOSING";
/**
 * Serialises everything that can change who owns a ministry (leave, remove, role change, ownership transfer, account deletion). It must be taken
 * before any membership row lock: two owners who each hold their own row and then want the other's would deadlock. public.account_delete (0269)
 * takes the same key.
 */
export const lockOwnership = (tx: Transaction, tenantId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('workspace-owners:' || ${tenantId.toLowerCase()}, 0))`);
/**
 * One transaction with the user and ministry context set, entered only by a member whose role has `permission`.
 *
 * Speed (Phase 8): the context costs two round trips instead of four. Both settings go in one statement, then one locked read of the
 * person's own membership row proves they belong to the ministry (row-level security lets it be read only once `app.tenant_id` is that
 * ministry, and the query also filters by the verified user id). No other statement runs before that check, and a failed check throws,
 * which rolls the transaction (and both settings, which are SET LOCAL) back.
 */
/** The whole of a capability check for a member's access token: the role's permission and, where the feature has one, the ministry's feature access. */
export function requireAccess(tenant: string, tenantId: string, access: string, permission: Permission): void {
  requirePermission(access, permission);
  const feature = featureAccessFor(permission);
  if (feature && !canAccessFeature(tenant, { tenantId, access }, feature.key, feature.level)) {
    throw new AccessError(403, message("Errors.workspaceAccessDenied"));
  }
}

export async function withTenant<T>(db: Database, userId: string, workspaceHint: string, permission: Permission,
  run: (tx: Transaction, tenantId: string, role: string, access: string) => Promise<T>, options: { changesOwnership?: boolean; /** Undo, export and the closing screen only: everything else is refused while the ministry closes. */ allowClosing?: boolean } = {}) {
  if (!userId) throw new AccessError(401, message("Errors.signInToContinue"));
  // Not a ministry id: no membership can match, so refuse before any database work.
  if (typeof workspaceHint !== "string" || !uuidShape.test(workspaceHint)) throw new AccessError(403, message("Errors.workspaceAccessDenied"), e2eReason("no_membership"));
  // The stored form (lowercase): functions that compare app.tenant_id as text must see the same id the database holds.
  const tenant = workspaceHint.toLowerCase();
  return db.transaction(async (tx) => {
    // Parameterized set_config(..., true) is SET LOCAL and resets on commit/rollback.
    // `closable` is false only on a database mid-upgrade, before public.ministry_closing exists (the same statement, so no extra round trip).
    const { rows: [context] } = await tx.execute<{ closable: boolean }>(sql`select set_config('app.user_id', ${userId}, true), set_config('app.tenant_id', ${tenant}, true),
      to_regprocedure('public.ministry_closing(uuid)') is not null as closable`);
    if (options.changesOwnership) await lockOwnership(tx, tenant);
    const [locked] = await tx.select({ ...member, closing: context?.closable ? sql<boolean>`public.ministry_closing(${tenant}::uuid)` : sql<boolean>`false` }).from(workspaceMembers).where(and(
      eq(workspaceMembers.userId, userId), eq(workspaceMembers.tenantId, tenant),
    )).for("share");
    if (!locked) throw new AccessError(403, message("Errors.workspaceAccessDenied"), { code: "NOT_A_MEMBER", ...e2eReason("no_membership") });
    if (locked.closing && !options.allowClosing) throw new AccessError(409, message("Errors.ministryClosing"), { code: "MINISTRY_CLOSING" });
    // A collaborator's grants are read inside the locked transaction. `access` is the role token (carries the grants); `role` is the role effective for this
    // capability, so callbacks that compare roles see what the database checks see (admin for manage, viewer for view).
    let access: string = locked.roleId, effective: string = locked.roleId;
    if (locked.roleId === "collaborator") {
      const rows = await tx.select().from(workspaceMemberAccess).where(and(eq(workspaceMemberAccess.tenantId, locked.tenantId), eq(workspaceMemberAccess.userId, userId)));
      const grants: AccessGrants = {}; for (const row of rows) grants[row.area] = row.level;
      access = roleToken("collaborator", grants); effective = effectiveRoleFor(grants, permission);
    }
    requireAccess(tenant, locked.tenantId, access, permission);
    return run(tx, locked.tenantId, effective, access);
  });
}
