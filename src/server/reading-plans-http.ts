import "server-only";
import { getDb, type Database } from "../db/client";
import { message } from "../i18n/messages";
import { bibleScreensEnabled } from "./bible-mode";
import { errorResponse, verifiedUser, verifyOrigin } from "./http";
import { readBoundedJson } from "./request-json";
import { AccessError } from "./permissions";
import { requireStaff } from "./platform/require-staff";

const headers = { "Cache-Control": "private, no-store" };
const off = () => new Response(null, { status: 404 });
function failure(error: unknown) {
  const response = errorResponse(error);
  response.headers.set("Cache-Control", headers["Cache-Control"]);
  return response;
}
const body = (request: Request) => readBoundedJson(request, 1024 * 1024, () => new AccessError(413, message("Errors.checkTheSuppliedDetails")));

type Run<P> = (args: { db: Database; user: string; params: P; body: unknown; request: Request }) => Promise<unknown>;
/** A signed-in route of the reading plans: off where the free app's Bible is off, own origin for writes. */
export function readingPlanRoute<P>(run: Run<P>, { write = false, status = 200 } = {}) {
  return async (request: Request, context: { params: Promise<P> }) => {
    if (!bibleScreensEnabled()) return off();
    try {
      if (write) verifyOrigin(request);
      const user = await verifiedUser(request), params = await context.params;
      const input = write && request.headers.get("content-type")?.includes("application/json") ? await body(request) : undefined;
      return Response.json(await run({ db: getDb(), user, params, body: input, request }), { status, headers });
    } catch (error) { return failure(error); }
  };
}
/** Harvest staff review: the staff role and the second check, as for Discover; anyone else gets the neutral not found. */
export function readingPlanStaffRoute<P>(run: Run<P>, { write = false } = {}) {
  return async (request: Request, context: { params: Promise<P> }) => {
    if (!bibleScreensEnabled()) return off();
    try {
      if (write) verifyOrigin(request);
      const gate = await requireStaff(request, "answer", { originChecked: true }), params = await context.params, sent = write ? await body(request) : undefined;
      return Response.json(await gate.run(() => run({ db: gate.db, user: gate.user, params, body: sent, request })), { headers });
    } catch (error) { return failure(error); }
  };
}
