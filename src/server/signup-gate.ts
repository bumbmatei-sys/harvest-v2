import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { communitiesEnabled } from "./communities-mode";
import { signupByInvitation } from "./signup-switch";

/**
 * Whether this address may get a sign-in code and, if new, an account: it has one already, it is on Harvest's list, or an invitation to a ministry,
 * project team, community or serving team waits for it. Always yes while the switch is off. The answer is never shown to the visitor.
 */
export async function maySignUp(db: Database, email: string) {
  if (!signupByInvitation()) return true;
  const { rows: [row] } = await db.execute<{ ok: boolean }>(sql`select public.signup_allowed(${email}) as ok`);
  return row.ok === true;
}

/** The header the sign-in page sends along: the page the person came from and will return to. */
export const signInLinkHeader = "x-harvest-link";

/**
 * A ministry's own link lets a newcomer in too: its open community (by address or QR code; hidden, invite-only, paused and closed ones do not count)
 * or a Harvest Connect invitation this browser still holds. Checked on the server; anything else is no.
 */
export async function linkMaySignUp(db: Database, headers: Headers | undefined) {
  if (!headers) return false;
  const slug = /^\/communities\/([a-z0-9][a-z0-9-]{1,46}[a-z0-9])(?:\?qr=(?:[a-f0-9]{32}|[0-9A-HJKMNP-TV-Z]{12}))?$/.exec(headers.get(signInLinkHeader) ?? "")?.[1];
  if (slug && communitiesEnabled()) {
    // Loaded here: both reach server-only modules, and sign-in itself is also loaded outside the server.
    const { getPublicCommunity } = await import("./community-joining");
    const community = await getPublicCommunity(db, slug).catch(() => null);
    if (community && (community.allowOpen || community.allowApply)) return true;
  }
  const flow = /(?:^|;\s*)harvest_connect_flow=([^;]+)/.exec(headers.get("cookie") ?? "")?.[1];
  if (!flow) return false;
  const { readInvitationFlow } = await import("./connect-invitations");
  return Boolean(await readInvitationFlow(db, flow).catch(() => null));
}

/** Where no mail goes out, wait about as long as sending takes, so the answer's timing tells little. */
export const likeSending = () => new Promise<void>((done) => setTimeout(done, 250 + Math.random() * 500));
