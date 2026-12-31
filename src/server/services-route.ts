import "server-only";

import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { errorResponse, verifiedUser, verifyOrigin } from "./http";
import { AccessError } from "./permissions";
import { readBoundedJson } from "./request-json";

const headers = { "Cache-Control": "private, no-store" };
type Run<P> = (args: { db: ReturnType<typeof getDb>; user: string; params: P; body: unknown; /** One per filled-in form: a repeat gets the first result. */ key: string | null }) => Promise<unknown>;

/** The service planning routes: signed in, same origin for changes, a bounded body, never cached. */
export function servicesRoute<P>(run: Run<P>, write = false) {
  return async (request: Request, context: { params: Promise<P> }) => {
    try {
      if (write) verifyOrigin(request);
      const user = await verifiedUser(request);
      const body = write && request.method !== "DELETE" ? await readBoundedJson(request, 400_000, () => new AccessError(413, message("Errors.checkTheSuppliedDetails"))) : undefined;
      return Response.json(await run({ db: getDb(), user, params: await context.params, body, key: request.headers.get("Idempotency-Key") }), { headers });
    } catch (error) { return errorResponse(error); }
  };
}
