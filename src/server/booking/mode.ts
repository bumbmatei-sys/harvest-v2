import { screensOpen } from "../staging-screens";

/** Hard-off in code: booking takes nothing from real people until the privacy and security decisions are approved (docs/decisions/hc-02-activation-gates.md). */
export const BOOKING_PRODUCTION_ENABLED = false;

const localTestDatabase = (raw: string | undefined) => {
  try { const url = new URL(raw ?? ""); return ["localhost", "127.0.0.1"].includes(url.hostname) && /^\/harvest_test(?:_|$)/.test(url.pathname); } catch { return false; }
};

/** The team's screens and their owner API. */
export const bookingScreensOpen = (env: Record<string, string | undefined> = process.env) => screensOpen(env) && env.VERCEL_ENV !== "production" && env.HARVEST_ENV !== "production";

/** The key of the signed links, and with it the whole visitor side: only on a disposable local database in synthetic mode, like the public forms. */
export function bookingKey(env: Record<string, string | undefined> = process.env) {
  if (env.HARVEST_ENV === "staging") return null;
  if (!BOOKING_PRODUCTION_ENABLED && [env.NODE_ENV, env.VERCEL_ENV, env.HARVEST_ENV].includes("production")) return null;
  const key = env.HARVEST_BOOKING_TEST_KEY ?? "";
  if (env.HARVEST_BOOKING !== "synthetic" || !/^[a-f0-9]{64}$/.test(key) || !localTestDatabase(env.DATABASE_URL)) return null;
  return Buffer.from(key, "hex");
}

/** Whether booking mails are sent (and the page may say one was). Off unless switched on in synthetic mode. */
export const bookingMailOn = (env: Record<string, string | undefined> = process.env) => bookingKey(env) !== null && env.HARVEST_BOOKING_MAIL === "synthetic";
