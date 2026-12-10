import { syntheticIntakeEnabled } from "./connect-intake-mode";

/** Real collection requires a separate activation change, including approval of the notice and key custody. */
export function syntheticReferralsEnabled(env: Record<string, string | undefined> = process.env) {
  return ![env.NODE_ENV, env.VERCEL_ENV, env.HARVEST_ENV].includes("production") &&
    env.HARVEST_CHURCH_REFERRALS === "synthetic" &&
    syntheticIntakeEnabled({ ...env, HARVEST_CONNECT_INTAKE: "synthetic" });
}
