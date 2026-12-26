import { getDb } from "../../db/client";
import { message } from "../../i18n/messages";
import { roleAllows, type StaffNeed } from "../../lib/staff-roles";
import { getAuth } from "../auth-instance";
import { verifyOrigin } from "../http";
import { AccessError } from "../permissions";
import { assertFreshSignIn, staffRole } from "./staff";

/**
 * The one staff check for a route: origin on writes, a session, an active staff role that allows `need`, and a fresh proof. Anyone who is not allowed gets the same neutral 404;
 * a stale proof gets 401 with `REAUTH_REQUIRED`. The proof is today's sign-in within 15 minutes; the Harvest team second check takes its place here, not in the callers.
 */
export async function requireStaff(request: Request, need: StaffNeed, now = new Date()) {
  if (request.method !== "GET" && request.method !== "HEAD") verifyOrigin(request);
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) throw new AccessError(401, message("Errors.signInToContinue"));
  const db = getDb(), role = await staffRole(db, session.user.id);
  if (!role || !roleAllows(role, need)) throw new AccessError(404, message("Errors.workspaceUnavailable"));
  assertFreshSignIn(session.session.createdAt, now);
  return { db, user: session.user.id, role };
}
