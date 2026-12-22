import "server-only";
import { getDb, type Database } from "../db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "./http";
import { ministerDirectoryEnabled } from "./minister-profile";
import { readBoundedJson } from "./request-json";
import type { Viewer } from "./minister-directory";

const headers = { "Cache-Control": "private, no-store" };
type Context = { params: Promise<{ tenantId?: string; ministerId?: string }> };

/** The directory's route wrapper, for the personal and the ministry addresses: off with the directory, a session, origin and a small body on writes. */
function wrap(ministry: boolean, run: (input: { db: Database; viewer: Viewer; ministerId: string; request: Request; body: unknown }) => Promise<unknown>) {
  return async (request: Request, context: Context) => {
    try {
      if (!ministerDirectoryEnabled()) return new Response(null, { status: 404, headers });
      const write = request.method !== "GET";
      if (write) verifyOrigin(request);
      // An address with no parameters is given none at all.
      const userId = await verifiedUser(request), params = (await context?.params) ?? {}, { ministerId = "" } = params;
      // Which ministry acts is decided by the address alone: a personal address never acts for one.
      const tenantId = ministry ? params.tenantId ?? "" : undefined;
      const body = write ? await readBoundedJson(request, 4_096) : undefined;
      const result = await run({ db: getDb(), viewer: { userId, tenantId }, ministerId, request, body });
      if (result instanceof Response) return result;
      return Response.json(result, { headers });
    } catch (error) { return errorResponse(error); }
  };
}

export const personalMinisterRoute = (run: Parameters<typeof wrap>[1]) => wrap(false, run);
export const ministryMinisterRoute = (run: Parameters<typeof wrap>[1]) => wrap(true, run);

export const photoResponse = ({ bytes, mime }: { bytes: Buffer; mime: string }) => new Response(new Uint8Array(bytes), {
  headers: { ...headers, "Content-Type": mime, "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline", "Content-Security-Policy": "sandbox; default-src 'none'" },
});
