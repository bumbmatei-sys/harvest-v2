import { chargeRateLimit, rateLimitResponse, type RateLimitCharge } from "./request-rate-limit";
import { getDb, type Database } from "../db/client";
import { bioVisitorKey } from "./link-in-bio-visitor";
import { workerSettings } from "./worker-settings";

/**
 * Throttles anonymous public reads (Discover, the public community page and its beacon, the public blog), C23 follow-up F1. Community unsubscribe is
 * deliberately not throttled (one-click POSTs come from mailbox providers' servers, many real people behind one address).
 *
 * - Identity: the same keyed-hashed visitor key the link-in-bio and give-page report limits use (`bioVisitorKey`), so no raw address is
 *   stored or logged. On Workers the key comes from the request scope's secret and `cf-connecting-ip`. No usable address means no key and
 *   no counting (the read is served), as for those routes.
 * - Store: the existing `rate_limits` table that sign-in's database rate limiter already uses, under a `public-read:` key prefix. One row per
 *   visitor and scope holds a one-minute fixed window. Expired rows of this prefix are deleted by a sweep on every 50th charge in each
 *   server process, so an idle visitor's hashed key stays until the next sweep after its window ends (not a fixed one minute).
 * - Answer: the neutral `{ error: "rate_limited" }` 429 with Retry-After that hosted forms and the giving reports use.
 */
export const PUBLIC_READ_WINDOW_MS = 60_000;
/** Requests per visitor per minute. A visitor is an address, so the pages people share links to leave room for a whole room opening one at once.
 * Opening Discover (its pages and listing APIs) has one budget; searching it, with words or filters, has its own (`discoverScope`). */
export const publicReadLimits = {
  discover: 600,
  "discover-search": 240,
  bible: 120,
  // Opening the church directory and searching it (`churchScope`) are counted apart, like Discover.
  "church-directory": 600,
  "church-directory-search": 240,
  // The church map's marks have their own budget, so panning the map never uses up the list's.
  "church-map": 600,
  "community-page": 600,
  "community-beacon": 600,
  // Link in bio share dialog: the page's QR code (SVG to show, PNG to save).
  "bio-qr": 30,
  // Link in bio gallery pictures (a page shows up to 12 per gallery block, and the viewer loads them again).
  "bio-photo": 4000,
  // A public event's picture, streamed through our own address. The largest of these reads, so it has the public files' budget, not the small pictures'.
  "event-cover": 1200,
  /** The public blog: index, article, feed and pictures share one budget (a page loads several pictures). */
  blog: 1200,
  /** Creator and author pages and "More from this creator" under a course or product share one budget. */
  "creator-page": 600,
  "ministry-profile": 600,
  /** A list of ministries or a map loads many pictures, and many people can share one address. */
  "ministry-picture": 4000,
  /** Also the pictures inside emails, which mail providers fetch for many readers from few addresses. */
  "public-file": 1200,
  health: 60,
} as const;
export type PublicReadScope = keyof typeof publicReadLimits;
export type PublicReadCharge = RateLimitCharge;
const PREFIX = "public-read:", SWEEP_EVERY = 50;
let charges = 0;

/** The address words and filters of Discover. Anything else in a link (a type, a sort, a page further on, a tracking tag) is still just opening it. */
const searchParams = ["q", "category", "language", "audience", "free", "saved", "open", "when"];
/** Whether any of `names` carries something: from an address, or from the body of a read sent as POST. */
function asks(params: unknown, names: string[]) {
  const read = (name: string) => params instanceof URLSearchParams ? params.get(name) : [(params as Record<string, unknown> | null)?.[name]].flat()[0];
  // Only words, numbers and lists of them count: a body of any other shape is refused later, and is counted as a visit first.
  const said = (value: unknown) => (typeof value === "string" && value.trim() !== "") || typeof value === "number";
  return names.some((name) => said(read(name)));
}
export function discoverScope(params: URLSearchParams | Record<string, string | string[] | undefined>): "discover" | "discover-search" {
  return asks(params, searchParams) ? "discover-search" : "discover";
}
/** The same for the church directory: words or a narrowing are a search; a position or a map area is just opening it. */
const churchSearchParams = ["name", "cityRegion", "denomination", "serviceDay", "language", "accessibility"];
export function churchScope(params: unknown): "church-directory" | "church-directory-search" {
  return asks(params, churchSearchParams) ? "church-directory-search" : "church-directory";
}

/** Counts one request for this visitor and scope. */
export function chargePublicRead(db: Database, scope: PublicReadScope, visitor: string, now = Date.now(), sweep = ++charges % SWEEP_EVERY === 0): Promise<PublicReadCharge> {
  return chargeRateLimit(db, PREFIX, `${scope}:${visitor}`, publicReadLimits[scope], PUBLIC_READ_WINDOW_MS, now, sweep);
}

/** The visitor key for these limits, from request headers. */
export function publicVisitorKey(headers: Headers, env: Record<string, string | undefined> = process.env) {
  const scope = workerSettings.getStore();
  return bioVisitorKey({ headers }, scope ? { BETTER_AUTH_SECRET: scope.authSecret, AUTH_IP_ADDRESS_HEADERS: "cf-connecting-ip" } : env);
}

/** Charges the request; a failure of the limiter itself never blocks the read. */
export async function publicReadCharge(headers: Headers, scope: PublicReadScope, db: Database = getDb()): Promise<PublicReadCharge> {
  const visitor = publicVisitorKey(headers);
  if (!visitor) return { limited: false };
  try { return await chargePublicRead(db, scope, visitor); } catch { console.error("public_read_limit_failed"); return { limited: false }; }
}

export const publicReadLimited = rateLimitResponse;

/** For route handlers: the 429 to return, or null to carry on. */
export async function throttlePublicRead(request: Request, scope: PublicReadScope): Promise<Response | null> {
  const charge = await publicReadCharge(request.headers, scope);
  return charge.limited ? publicReadLimited(charge.retryAfter) : null;
}
