import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../db/client";
import { getDb } from "../../db/client";
import { message } from "../../i18n/messages";
import { getAuth } from "../auth-instance";
import { errorResponse, verifyOrigin } from "../http";
import { ministerDirectoryEnabled } from "../minister-profile";
import { AccessError } from "../permissions";
import { withUser } from "../tenancy";
import { assertFreshSignIn, staffRole } from "./staff";
import { roleAllows } from "../../lib/staff-roles";

// Reports of minister profiles and takedown: active platform staff admins only, re-checked by the database, audited.
const notFound = () => new AccessError(404, message("Errors.workspaceUnavailable"));
function isNotStaff(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown; cause?: unknown };
  if (e.code === "P0001" && typeof e.message === "string" && e.message.includes("not staff")) return true;
  return isNotStaff(e.cause);
}
async function staff<T>(db: Database, user: string, run: (tx: Parameters<Parameters<typeof withUser>[2]>[0]) => Promise<T>) {
  try { return await withUser(db, user, run); } catch (error) { if (isNotStaff(error)) throw notFound(); throw error; }
}

export type StaffMinisterReport = {
  id: string; ministerId: string; reason: string; note: string; createdAt: string;
  displayName: string; about: string; experience: string; denominationOther: string | null; skills: string[]; suspended: boolean;
};

export async function staffMinisterReports(db: Database, user: string) {
  return staff(db, user, async (tx) => ({ items: (await tx.execute<{ v: StaffMinisterReport[] }>(sql`select public.platform_minister_reports() as v`)).rows[0].v }));
}

export type StaffInquiryReport = { id: string; ministryId: string | null; name: string; reason: string; message: string; reportedAt: string };

/** Undecided reports, oldest first, 100 a page. */
export async function staffInquiryReports(db: Database, user: string, raw: { afterAt?: string | null; after?: string | null } = {}) {
  const cursor = z.strictObject({ afterAt: z.iso.datetime({ offset: true }).nullish(), after: z.uuid().nullish() })
    .refine((query) => Boolean(query.after) === Boolean(query.afterAt)).safeParse(raw);
  if (!cursor.success) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  const rows = await staff(db, user, async (tx) => (await tx.execute<{ v: StaffInquiryReport[] }>(
    sql`select public.platform_inquiry_reports(${cursor.data.afterAt ?? null}::timestamptz, ${cursor.data.after ?? null}::uuid) as v`)).rows[0].v);
  const items = rows.slice(0, 100), last = items.at(-1);
  return { items, next: rows.length > 100 && last ? { after: last.id, afterAt: last.reportedAt } : null };
}

export async function staffResolveInquiry(db: Database, user: string, rawId: string) {
  const id = z.uuid().safeParse(rawId);
  if (!id.success || !(await staff(db, user, async (tx) => (await tx.execute<{ r: boolean }>(sql`select public.platform_inquiry_resolve(${id.data}::uuid) as r`)).rows[0].r))) throw notFound();
  return { resolved: true };
}

export async function staffDecideMinister(db: Database, user: string, rawId: string, raw: unknown) {
  const id = z.uuid().safeParse(rawId), body = z.strictObject({ suspended: z.boolean() }).safeParse(raw);
  if (!id.success || !body.success) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  const done = await staff(db, user, async (tx) => (await tx.execute<{ r: boolean }>(sql`select public.platform_minister_decide(${id.data}::uuid, ${body.data.suspended}) as r`)).rows[0].r);
  if (!done) throw notFound();
  return { suspended: body.data.suspended };
}

const headers = { "Cache-Control": "private, no-store" };
/** Off with the directory, origin on writes, a session, a sign-in within 15 minutes and the staff admin role; anyone else gets a neutral 404. */
export async function ministerStaffResponse(request: Request, write: boolean, run: (db: Database, user: string) => Promise<unknown>, now = () => new Date()) {
  try {
    if (!ministerDirectoryEnabled()) throw notFound();
    if (write) verifyOrigin(request);
    const session = await getAuth().api.getSession({ headers: request.headers });
    if (!session) throw new AccessError(401, message("Errors.signInToContinue"));
    const db = getDb();
    if (!roleAllows(await staffRole(db, session.user.id), "publish")) throw notFound();
    assertFreshSignIn(session.session.createdAt, now());
    return Response.json(await run(db, session.user.id), { headers });
  } catch (error) {
    const response = errorResponse(error);
    Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
    return response;
  }
}
