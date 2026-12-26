import { sql } from "drizzle-orm";
import { getDb, type Database } from "../../db/client";
import { message } from "../../i18n/messages";
import { roleAllows, type StaffNeed } from "../../lib/staff-roles";
import { getAuth } from "../auth-instance";
import { verifyOrigin } from "../http";
import { AccessError } from "../permissions";
import { withUser } from "../tenancy";
import { staffRole } from "./staff";
import { staffSession } from "./staff-session";

const notFound = () => new AccessError(404, message("Errors.workspaceUnavailable"));
export const secondCheckNeeded = () => new AccessError(401, message("Errors.signInToContinue"), { code: "REAUTH_REQUIRED" });
/** A staff function's refusal, as the answer to give: the neutral 404, or 401 to do the second check again. Anything else is returned as it is. */
export function staffError(error: unknown): unknown {
  for (let at = error as { code?: unknown; message?: unknown; cause?: unknown } | undefined; at && typeof at === "object"; at = at.cause as typeof at) {
    if (at.code !== "P0001" || typeof at.message !== "string") continue;
    if (at.message.includes("second check required")) return secondCheckNeeded();
    if (at.message.includes("not staff")) return notFound();
  }
  return error;
}

/**
 * The one staff gate, for routes and pages: an active role that allows `need` (else the neutral 404) and a second check passed in this session within
 * 12 hours (else 401 `REAUTH_REQUIRED`). The database functions behind the screens ask again, with 15 minutes for everything that is not a list.
 */
export async function gateStaff(db: Database, session: { user: { id: string }; session: { id: string } }, need: StaffNeed) {
  return staffSession.run(session.session.id, async () => {
    const role = await staffRole(db, session.user.id);
    if (!role || !roleAllows(role, need)) throw notFound();
    const passed = await withUser(db, session.user.id, async tx => (await tx.execute<{ r: boolean }>(sql`select public.platform_staff_passed(${need}, false) as r`)).rows[0]!.r);
    if (!passed) throw secondCheckNeeded();
    return role;
  });
}

/** `gateStaff` for a route that has only the request: origin on writes (unless the wrapper did it) and a session first. `run` works inside the session, which the database checks. */
export async function requireStaff(request: Request, need: StaffNeed, { originChecked = false } = {}) {
  if (!originChecked && request.method !== "GET" && request.method !== "HEAD") verifyOrigin(request);
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) throw new AccessError(401, message("Errors.signInToContinue"));
  const db = getDb(), role = await gateStaff(db, session, need);
  return { db, user: session.user.id, role, run: <T>(work: () => Promise<T>) => staffSession.run(session.session.id, async () => { try { return await work(); } catch (error) { throw staffError(error); } }) };
}
