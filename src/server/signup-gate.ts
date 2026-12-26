import "server-only";
import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { runtimeEnv } from "../lib/env";

/** "Sign-up by invitation" (U01-12): off unless the server says so. */
export const signupByInvitation = (env: Record<string, string | undefined> = runtimeEnv()) => env.HARVEST_SIGNUP_BY_INVITATION === "enabled";

/**
 * Whether this address may get a sign-in code and, if new, an account: it has one already, it is on Harvest's list, or an invitation to a ministry,
 * project team, community or serving team waits for it. Always yes while the switch is off. The answer is never shown to the visitor.
 */
export async function maySignUp(db: Database, email: string) {
  if (!signupByInvitation()) return true;
  const { rows: [row] } = await db.execute<{ ok: boolean }>(sql`select public.signup_allowed(${email}) as ok`);
  return row.ok === true;
}

/** Where no mail goes out, wait about as long as sending takes, so the answer's timing tells little. */
export const likeSending = () => new Promise<void>((done) => setTimeout(done, 250 + Math.random() * 500));
