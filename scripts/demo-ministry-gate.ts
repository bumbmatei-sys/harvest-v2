import { qaSeedTarget, qaSyntheticEmail } from "../src/server/qa-preview-gate";

type Env = Readonly<Record<string, string | undefined>>;
/** Accounts the demo ministry may be created for: the reserved synthetic domains only (RFC 2606), as the browser tests sign in with. */
export const demoOwnerEmail = (email: string) => qaSyntheticEmail(email) || /^[a-z0-9][a-z0-9._+-]{0,63}@example\.test$/.test(email);

/**
 * The demo ministry seed's gate: never production, only with the explicit HARVEST_DEMO_SEED=1 flag, and only against the local test database
 * the browser tests use (HARVEST_ENV=test, a loopback harvest_test* database, the harvest_app login: the QA seed's `test` stage). A preview or
 * staging target is refused here even though the QA seed accepts it. Throws DEMO_SEED_* or QA_SEED_*.
 */
export function demoSeedTarget(env: Env) {
  if ([env.NODE_ENV, env.HARVEST_ENV, env.VERCEL_ENV, env.VERCEL_TARGET_ENV].includes("production")) throw new Error("DEMO_SEED_ENV_REFUSED");
  if (env.HARVEST_DEMO_SEED !== "1") throw new Error("DEMO_SEED_FLAG_REQUIRED");
  if (env.HARVEST_ENV !== "test") throw new Error("DEMO_SEED_ENV_REFUSED");
  const { url } = qaSeedTarget(env);
  const owner = env.HARVEST_DEMO_OWNER_EMAIL ?? "";
  if (!demoOwnerEmail(owner)) throw new Error("DEMO_SEED_OWNER_REFUSED");
  // The optional admin connection only back-dates the demo people; it must point at the same local test database.
  let admin: string | null = null;
  if (env.HARVEST_DEMO_ADMIN_URL) {
    let parsed: URL, app: URL;
    try { parsed = new URL(env.HARVEST_DEMO_ADMIN_URL); app = new URL(url); } catch { throw new Error("DEMO_SEED_ADMIN_REFUSED"); }
    if (!["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname) || parsed.pathname !== app.pathname || parsed.port !== app.port) throw new Error("DEMO_SEED_ADMIN_REFUSED");
    admin = parsed.href;
  }
  return { url, owner, admin };
}
