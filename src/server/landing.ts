import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, type Database } from "../db/client";
import { landingPath, lastMinistryCookie, ministryHomePath, ownsMinistry } from "../lib/ministry-landing";
import { requestSession } from "./request-session";
import { listWorkspaces } from "./workspaces";
import { ownedClosingMinistries } from "./ministry-closing";

/**
 * The person's ministries (each with its role) and where they land. This is the one rule `/`, `/workspaces`, sign-in's default and the start
 * page use. It reads only the person's own memberships, so it runs under the person's context and needs no tenant.
 */
export async function landingFor(db: Database, userId: string, lastOpened: string | null | undefined) {
  const ministries = await listWorkspaces(db, userId);
  // With no open ministry, an owner of a closing one lands on its screen: that is where it can still be kept.
  const closing = ministries.length === 0 ? (await ownedClosingMinistries(db, userId))[0] : undefined;
  return { ministries, owns: ownsMinistry(ministries), path: closing ? ministryHomePath(closing.tenantId) : landingPath(ministries, lastOpened) };
}

/** Sends a signed-in person to their landing page, or (by default) to sign-in when nobody is signed in; the app's start passes the first-run welcome. */
export async function redirectToLanding(signedOut = "/sign-in"): Promise<void> {
  const session = await requestSession();
  if (!session) redirect(signedOut);
  const lastOpened = (await cookies()).get(lastMinistryCookie)?.value;
  redirect((await landingFor(getDb(), session.user.id, lastOpened)).path);
}
