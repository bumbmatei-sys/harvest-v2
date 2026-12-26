import { type Database } from "../../db/client";
import { errorResponse, verifyOrigin } from "../http";
import { DiscoverValidationError, invalid } from "../discover/owner";
import { discoverRouteDeps } from "../discover/gate";
import { assertDiscoverEnabled, type DiscoverDeps } from "../discover/registry";
import { readBoundedJson } from "../request-json";
import { requireStaff } from "./require-staff";

const headers = { "Cache-Control": "private, no-store" };
/**
 * Staff route wrapper: hard-off first (the Discover literal switch), then origin for writes, a session, an active staff role and a passed second check. Anyone who
 * is not active staff gets the same neutral 404 as an unknown route; a missing or old check gets 401 with `REAUTH_REQUIRED`.
 */
export async function platformResponse(request: Request, write: boolean, run: (db: Database, user: string) => Promise<unknown>, status = 200, deps: DiscoverDeps = discoverRouteDeps()) {
  try {
    assertDiscoverEnabled(deps);
    if (write) verifyOrigin(request);
    const gate = await requireStaff(request, "answer", { originChecked: true });
    return Response.json(await gate.run(() => run(gate.db, gate.user)), { status, headers });
  } catch (error) {
    const response = error instanceof DiscoverValidationError ? Response.json({ error: error.message, details: error.details }, { status: error.status }) : errorResponse(error);
    Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
    return response;
  }
}
export const platformBody = (request: Request) => readBoundedJson(request, 4_096, () => invalid("DISCOVER_REQUEST_TOO_LARGE")) as Promise<unknown>;
