import "server-only";
import { getDb, type Database } from "../db/client";
import { churchDirectoryListingEnabled } from "./church-directory";
import { errorResponse, verifiedUser, verifyOrigin } from "./http";
import { ministerDirectoryEnabled } from "./minister-profile";
import { readBoundedJson } from "./request-json";

const headers = { "Cache-Control": "private, no-store" };
type Context = { params: Promise<Record<string, string>> };

export const gates = { ministers: () => ministerDirectoryEnabled(), churches: () => churchDirectoryListingEnabled(), either: () => ministerDirectoryEnabled() || churchDirectoryListingEnabled() };

/** 404 while the directory is closed, before anything else; then a session, the right origin and a small body on writes. */
export function inquiryRoute(gate: keyof typeof gates, run: (input: { db: Database; userId: string; params: Record<string, string>; body: unknown }) => Promise<unknown>) {
  return async (request: Request, context: Context) => {
    try {
      if (!gates[gate]()) return new Response(null, { status: 404, headers });
      const write = request.method !== "GET";
      if (write) verifyOrigin(request);
      const userId = await verifiedUser(request), params = (await context?.params) ?? {};
      const body = write && request.method !== "DELETE" ? await readBoundedJson(request, 8_192) : undefined;
      return Response.json(await run({ db: getDb(), userId, params, body }), { headers });
    } catch (error) { return errorResponse(error); }
  };
}
