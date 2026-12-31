import { createHash } from "node:crypto";
import { getDb } from "@/db/client";
import { message } from "../i18n/messages";
import { publicVisitorKey } from "./public-read-limit";
import { chargeRateLimit } from "./request-rate-limit";

/**
 * Read limits whose numbers are set by the deployment (docs/setup/switches.md), like sign-in's. A setting that is left out or unreadable
 * means no limit. Counted per visitor (public-read-limit.ts) in the existing `rate_limits` table, in one-minute windows.
 */
const settings = {
  picture: "HARVEST_PUBLIC_PICTURE_READS_PER_MINUTE",
  "calendar-feed": "HARVEST_CALENDAR_FEED_READS_PER_MINUTE",
} as const;
const WINDOW_MS = 60_000, PREFIX = "set-read:", SWEEP_EVERY = 50;
let charges = 0;

/** The shape every calendar link has: a 43-character secret and ".ics". */
export const isCalendarFeedFile = (file: string) => /^[A-Za-z0-9_-]{43}\.ics$/.test(file);

/**
 * The 429 to return, or null to carry on. `address` counts each address of a feed on its own, so a calendar service that reads many
 * people's feeds from one place is not held back. A failure of the limiter itself never blocks the read.
 */
export async function throttleConfiguredRead(request: Request, scope: keyof typeof settings, address?: string): Promise<Response | null> {
  const value = process.env[settings[scope]]?.trim() ?? "";
  if (!/^[1-9]\d{0,6}$/.test(value)) return null;
  const visitor = publicVisitorKey(request.headers);
  if (!visitor) return null;
  const key = address === undefined ? `${scope}:${visitor}` : `${scope}:${visitor}:${createHash("sha256").update(address).digest("hex")}`;
  try {
    const charge = await chargeRateLimit(getDb(), PREFIX, key, Number(value), WINDOW_MS, Date.now(), ++charges % SWEEP_EVERY === 0);
    if (!charge.limited) return null;
    return Response.json({ error: message("Errors.tooManyReadsTryAgain", { seconds: charge.retryAfter }) },
      { status: 429, headers: { "Retry-After": String(charge.retryAfter), "Cache-Control": "no-store" } });
  } catch { console.error("configured_read_limit_failed"); return null; }
}
