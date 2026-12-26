import { sql } from "drizzle-orm";
import type { Transaction } from "../db/client";
import { runtimeEnv } from "../lib/env";

// Kept apart from signup-gate: workspaces.ts takes this, and scripts and tests load it outside the server.

/** "Sign-up by invitation" (U01-12): off unless the server says so. */
export const signupByInvitation = (env: Record<string, string | undefined> = runtimeEnv()) => env.HARVEST_SIGNUP_BY_INVITATION === "enabled";

/** Whether this signed-in person may start a ministry: anyone while the switch is off, only Harvest's list while it is on. */
export async function mayStartMinistry(tx: Transaction) {
  if (!signupByInvitation()) return true;
  const { rows: [row] } = await tx.execute<{ ok: boolean }>(sql`select public.signup_listed() as ok`);
  return row.ok === true;
}
