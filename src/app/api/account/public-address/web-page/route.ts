import { getDb } from "@/db/client";
import { readPersonalJson } from "@/server/request-json";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { ministerDirectoryEnabled } from "@/server/minister-profile";
import { setPersonWebPage } from "@/server/public-address";

export async function PUT(request: Request) {
  try {
    if (!ministerDirectoryEnabled()) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    verifyOrigin(request);
    return Response.json(await setPersonWebPage(getDb(), await verifiedUser(request), await readPersonalJson(request)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
