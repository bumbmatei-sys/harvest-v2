import { headers } from "next/headers";
import { after } from "next/server";
import { apiDenialRoute, apiDenialRouteHeader } from "../lib/api-denial-route";
import { e2eDenialDetails } from "./e2e-diagnostics";
import { message } from "../i18n/messages";
import "server-only";
import { getAuth } from "./auth-instance";
import { appOrigin, siteAddresses, visitorOrigin } from "../lib/site-address";
import { AccessError } from "./permissions";
import { ZodError } from "zod";
export async function verifiedSessionUser(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) throw new AccessError(401, message("Errors.signInToContinue"));
  return session.user;
}
export async function verifiedUser(request: Request) {
  return (await verifiedSessionUser(request)).id;
}
export function verifyOrigin(request: Request) {
  if (request.headers.get("origin") !== appOrigin()) {
    throw new AccessError(403, message("Errors.requestOriginDenied"));
  }
}
/** For a public page's own visitor actions (message, report, click, sign-up) and nothing else: the write comes from the address it was sent to, app or website. */
export function verifyVisitorOrigin(request: Request) {
  if (request.headers.get("origin") !== visitorOrigin(request, siteAddresses())) {
    throw new AccessError(403, message("Errors.requestOriginDenied"));
  }
}
function hasSqlState(error: unknown, codes: string[]): boolean {
  if (!error || typeof error !== "object") return false;
  return ("code" in error && typeof error.code === "string" && codes.includes(error.code)) || ("cause" in error && hasSqlState(error.cause, codes));
}
/** The database's five-character error code, if any: it says what kind of failure it was and carries no value from the row or the request. */
function sqlState(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  if ("code" in error && typeof error.code === "string" && /^[0-9A-Z]{5}$/.test(error.code)) return error.code;
  return "cause" in error ? sqlState(error.cause) : undefined;
}
// U01-12. One line per failed request: the route's shape (never its ids) and the database code. Never the error's message.
function logFailure(error: unknown) {
  const code = sqlState(error) ?? "none";
  try {
    const requestHeaders = headers();
    after(async () => {
      const route = (await requestHeaders).get(apiDenialRouteHeader);
      console.error("request_failed", { route: route && apiDenialRoute(route) === route ? route : "/api/:route", code });
    });
  } catch { console.error("request_failed", { code }); }
}
function logDenial(reason: "permission_denied" | "origin_denied" | "row_policy_denied") {
  try {
    const requestHeaders = headers();
    after(async () => {
      const route = (await requestHeaders).get(apiDenialRouteHeader);
      console.warn({ route: route && apiDenialRoute(route) === route ? route : "/api/:route", reason });
    });
  } catch {
    // Callers outside the request lifecycle cannot identify a route.
  }
}
export function errorResponse(error: unknown) {
  if (error instanceof AccessError) {
    if (error.status === 403) logDenial(error.message === message("Errors.requestOriginDenied") ? "origin_denied" : "permission_denied");
    return Response.json({ error: error.message, ...(error.details ? { details: error.details } : {}) }, { status: error.status });
  }
  if (error instanceof ZodError || error instanceof SyntaxError) return Response.json({ error: message("Errors.checkTheSuppliedDetails") }, { status: 400 });
  if (hasSqlState(error, ["42501"])) {
    logDenial("row_policy_denied");
    // Browser-test server only: name the table and constraint of the refused statement (no values) so an intermittent denial can be traced.
    const pg = error && typeof error === "object" ? ("cause" in error && error.cause && typeof error.cause === "object" ? error.cause : error) as { table?: string; constraint?: string; routine?: string; message?: string } : {};
    const details = e2eDenialDetails(pg);
    return Response.json({ error: message("Errors.workspaceAccessDenied"), ...(details ? { details } : {}) }, { status: 403 });
  }
  // P0404: a community Harvest paused refuses joins and forum or chat writes in the database (0184); the same answer as a missing community.
  if (hasSqlState(error, ["P0404"])) return Response.json({ error: message("Errors.communityNotFound") }, { status: 404 });
  // P0423: an archived community takes no new writing and no new members (0344).
  if (hasSqlState(error, ["P0423"])) return Response.json({ error: message("Errors.communityArchived") }, { status: 409 });
  // P0507, P0508: the storage limits every upload path meets in the database (0397).
  if (hasSqlState(error, ["P0507"])) return Response.json({ error: message("Errors.ministryStorageIsFull"), details: { reason: "storage_full" } }, { status: 409 });
  if (hasSqlState(error, ["P0509"])) return Response.json({ error: message("Errors.tooManyUnfinishedUploads"), details: { reason: "storage_unfinished" } }, { status: 429 });
  if (hasSqlState(error, ["P0508"])) return Response.json({ error: message("Errors.todaysUploadLimitIsReached"), details: { reason: "storage_day" } }, { status: 429, headers: { "Retry-After": "3600" } });
  // P0429: a database write limit (0129 community_write_rate_guard). The same answer whatever the limit or the record.
  if (hasSqlState(error, ["P0429"])) return Response.json({ error: message("Errors.communityWriteLimited") }, { status: 429, headers: { "Retry-After": "600" } });
  if (hasSqlState(error, ["40P01", "40001"])) return Response.json({ error: message("Errors.thisRecordChangedReloadAndTryAgain"), details: { reason: "stale" } }, { status: 409 });
  logFailure(error);
  return Response.json({ error: message("Errors.somethingWentWrongPleaseTryAgain") }, { status: 500 });
}
/** Search params as a record, keeping repeated keys (such as f=) as arrays. */
export function searchParamsRecord(url: string) {
  const record: Record<string, string | string[]> = {};
  for (const [key, value] of new URL(url).searchParams) { const previous = record[key]; record[key] = previous === undefined ? value : Array.isArray(previous) ? [...previous, value] : [previous, value]; }
  return record;
}
