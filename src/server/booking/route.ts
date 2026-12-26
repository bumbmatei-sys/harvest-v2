import { getDb } from "../../db/client";
import { errorResponse, verifiedSessionUser, verifyOrigin, verifyVisitorOrigin } from "../http";
import { optionalSession } from "../page-session";
import { readBoundedJson } from "../request-json";
import { workerSettings } from "../worker-settings";
import { sendBookingMails } from "./send";
import { publicVisitorKey } from "../public-read-limit";
import { chargeRateLimit, rateLimitResponse } from "../request-rate-limit";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
class TooLarge extends Error {}
type Args<P> = { db: ReturnType<typeof getDb>; params: P; body: unknown; request: Request; query: Record<string, string> };
const query = (request: Request) => Object.fromEntries(new URL(request.url).searchParams.entries());

async function read(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new SyntaxError("INVALID_CONTENT_TYPE");
  return readBoundedJson(request, 8 * 1024, () => new TooLarge());
}
const answer = (result: unknown) => result instanceof Response ? result : Response.json(result, { headers });
/** What a change just made due (booked, moved, cancelled) leaves at once; a failure never fails the change. */
const sendDue = (db: Args<unknown>["db"]) => sendBookingMails(db).then(() => undefined, () => console.error("booking_mail_round_failed"));

/** A visitor's request: limited per address, same origin for anything that changes, never cached. */
export function visitorRoute<P>(run: (args: Args<P> & { visitor: string; user: () => Promise<string | null> }) => Promise<unknown>, options: { write: boolean }) {
  return async (request: Request, context: { params: Promise<P> }) => {
    try {
      if (workerSettings.getStore()) return new Response(null, { status: 404, headers });
      if (options.write) verifyVisitorOrigin(request);
      const visitor = publicVisitorKey(request.headers) ?? "unknown", db = getDb();
      const limit = await chargeRateLimit(db, "booking:", `${options.write ? "write" : "read"}:${visitor}`, options.write ? 20 : 120, 60_000, Date.now(), false);
      if (limit.limited) return rateLimitResponse(limit.retryAfter);
      const json = options.write && request.headers.get("content-type")?.startsWith("application/json");
      const result = await run({ db, params: await context.params, body: json ? await read(request) : undefined, request, query: query(request), visitor,
        user: async () => (await optionalSession().catch(() => null))?.user.id ?? null });
      if (options.write) await sendDue(db);
      return answer(result);
    } catch (error) {
      if (error instanceof TooLarge) return Response.json({ error: "body_too_large" }, { status: 413, headers });
      return errorResponse(error);
    }
  };
}

/** The team's request: a verified session, the same-origin check on writes, never cached. */
export function teamRoute<P>(run: (args: Args<P> & { user: string }) => Promise<unknown>, options: { write: boolean }) {
  return async (request: Request, context: { params: Promise<P> }) => {
    try {
      if (options.write) verifyOrigin(request);
      const user = (await verifiedSessionUser(request)).id;
      const body = options.write && request.headers.get("content-type")?.startsWith("application/json") ? await read(request) : undefined;
      const db = getDb(), result = await run({ db, user, params: await context.params, body, request, query: query(request) });
      if (options.write) await sendDue(db);
      return answer(result);
    } catch (error) {
      if (error instanceof TooLarge) return Response.json({ error: "body_too_large" }, { status: 413, headers });
      return errorResponse(error);
    }
  };
}
