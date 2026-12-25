import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { auditLogs, ministryClosings } from "../db/schema";
import { message } from "../i18n/messages";
import { uuidInput } from "../lib/contact-input";
import { releaseOfficeAccounts } from "./office-provider/release";
import type { OfficeRevoker } from "./account-deletion";
import { AccessError } from "./permissions";
import { assertFreshSignIn } from "./platform/staff";
import { withTenant } from "./tenancy";

/** Closing and keeping a ministry need a sign-in within the last 15 minutes: the same rule as deleting an account. */
export const CLOSING_FRESH_SIGN_IN_MINUTES = 15;
/** A closed ministry is erased this many days after closing. The erase job is off. */
export const CLOSING_DAYS = 30;

const closeInput = z.object({ name: z.string().max(200) }).strict();
type Outcome = "done" | "unchanged" | "not_owner" | "not_found" | "wrong_name";

async function set(db: Database, userId: string, workspace: string, name: string, close: boolean) {
  const outcome = await withTenant(db, userId, uuidInput.parse(workspace), "workspace:read", async (tx, tenantId) => {
    const result = (await tx.execute<{ v: Outcome }>(sql`select public.ministry_set_closing(${tenantId}::uuid, ${name}, ${close}) as v`)).rows[0]!.v;
    if (result === "done") await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: close ? "ministry.close" : "ministry.keep", targetId: tenantId, metadata: {} });
    return result;
  }, { allowClosing: true });
  if (outcome === "not_owner") throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
  if (outcome === "not_found") throw new AccessError(404, message("Errors.workspaceUnavailable"));
  if (outcome === "wrong_name") throw new AccessError(400, message("Errors.closeMinistryName"), { code: "NAME_MISMATCH" });
}

/** The day the ministry was closed, for a member's closing screen; null while it is open. */
export function ministryClosing(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "workspace:read", async (tx, tenantId) => {
    const [row] = await tx.select({ closedAt: ministryClosings.closedAt }).from(ministryClosings).where(sql`${ministryClosings.tenantId} = ${tenantId}`);
    return row ? { closedAt: row.closedAt.toISOString(), erasedAfter: new Date(row.closedAt.getTime() + CLOSING_DAYS * 86_400_000).toISOString() } : null;
  }, { allowClosing: true });
}

/**
 * Close the ministry: the owner, a fresh sign-in and the ministry's name. Public pages, joins and sends stop at once (database triggers and policies);
 * the Google and Microsoft accounts are let go there too and disconnected at the provider right after, or by the release job if this try fails.
 */
export async function closeMinistry(db: Database, userId: string, workspace: string, signedInAt: Date | string | null | undefined, raw: unknown, now = new Date(), office: OfficeRevoker = null) {
  assertFreshSignIn(signedInAt, now, CLOSING_FRESH_SIGN_IN_MINUTES);
  const input = closeInput.safeParse(raw);
  if (!input.success) throw new AccessError(400, message("Errors.closeMinistryName"), { code: "NAME_MISMATCH" });
  await set(db, userId, workspace, input.data.name, true);
  if (office) await releaseOfficeAccounts(db, { ...office, now: () => now }, 25).catch(() => undefined);
}

/** Keep the ministry after all: the owner and a fresh sign-in. Pages come back; cancelled sends stay cancelled and accounts are linked again. */
export async function keepMinistry(db: Database, userId: string, workspace: string, signedInAt: Date | string | null | undefined, now = new Date()) {
  assertFreshSignIn(signedInAt, now, CLOSING_FRESH_SIGN_IN_MINUTES);
  await set(db, userId, workspace, "", false);
}
