import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { message } from "../i18n/messages";
import { publicVisitorKey } from "./public-read-limit";
import { chargeRateLimit } from "./request-rate-limit";

/**
 * Read limits whose numbers are set by the deployment (docs/setup/switches.md), like sign-in's. A setting that is left out means no limit;
 * one that cannot be read means no limit and a log line naming it. Counted per visitor (public-read-limit.ts) in the existing `rate_limits`
 * table, in one-minute windows. A failure of the limiter itself never blocks the read.
 */
const settings = {
  picture: "HARVEST_PUBLIC_PICTURE_READS_PER_MINUTE",
  "calendar-feed": "HARVEST_CALENDAR_FEED_READS_PER_MINUTE",
} as const;
const WINDOW_MS = 60_000, PREFIX = "set-read:", SWEEP_EVERY = 50;
let charges = 0;

function setLimit(scope: keyof typeof settings) {
  const value = process.env[settings[scope]]?.trim() ?? "";
  if (/^[1-9]\d{0,6}$/.test(value)) return Number(value);
  if (value) console.warn("configured_read_limit_unreadable", { setting: settings[scope] });
  return null;
}
const refusal = (seconds: number) => Response.json({ error: message("Errors.tooManyReadsTryAgain", { seconds }) },
  { status: 429, headers: { "Retry-After": String(seconds), "Cache-Control": "no-store" } });

/** Counts one read under `key`; the 429 to answer with, or null. */
async function charge(key: string, max: number) {
  try {
    const result = await chargeRateLimit(getDb(), PREFIX, key, max, WINDOW_MS, Date.now(), ++charges % SWEEP_EVERY === 0);
    return result.limited ? refusal(result.retryAfter) : null;
  } catch { console.error("configured_read_limit_failed"); return null; }
}

/** The 429 if `key` has used up its window, without counting. */
async function usedUp(key: string, max: number) {
  try {
    const now = Date.now();
    const { rows: [row] } = await getDb().execute<{ count: number; last_request: string | number }>(sql`
      select count, last_request from rate_limits where key = ${`${PREFIX}${key}`} and last_request > ${now - WINDOW_MS}`);
    return row && Number(row.count) >= max ? refusal(Math.max(1, Math.ceil((Number(row.last_request) + WINDOW_MS - now) / 1000))) : null;
  } catch { console.error("configured_read_limit_failed"); return null; }
}

/** The 429 to return, or null to carry on. */
export async function throttlePictureRead(request: Request): Promise<Response | null> {
  const max = setLimit("picture"), visitor = max === null ? null : publicVisitorKey(request.headers);
  return max === null || !visitor ? null : charge(`picture:${visitor}`, max);
}

/** The shape every calendar link has: a 43-character secret and ".ics". */
const isCalendarFeedFile = (file: string) => /^[A-Za-z0-9_-]{43}\.ics$/.test(file);

/**
 * A calendar link's answer under the limit. A link that is found is counted on its own, so a calendar service that reads many people's
 * links from one place is not held back; a refused one is not read again until its minute ends. Names that are not found share one count per
 * visitor, so made-up names add one row and no more, and a name that could not be a link is not counted at all.
 */
export async function throttleFeedRead(request: Request, file: string, answer: () => Promise<Response>): Promise<Response> {
  const max = isCalendarFeedFile(file) ? setLimit("calendar-feed") : null, visitor = max === null ? null : publicVisitorKey(request.headers);
  if (max === null || !visitor) return answer();
  const link = `calendar-feed:${visitor}:${createHash("sha256").update(file).digest("hex")}`;
  const over = await usedUp(link, max);
  if (over) return over;
  const response = await answer();
  if (response.status === 404) return await charge(`calendar-feed-miss:${visitor}`, max) ?? response;
  return response.ok ? await charge(link, max) ?? response : response;
}
