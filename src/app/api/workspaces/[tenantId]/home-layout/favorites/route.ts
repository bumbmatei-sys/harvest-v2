import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { saveHomeFavorites } from "@/server/home-layout";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { AccessError } from "@/server/permissions";
import { readBoundedJson } from "@/server/request-json";

/** The signed-in person's own Home favorites in this ministry (the phone app grid's Edit mode). Same-origin writes, never cached. */
export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };

export async function PUT(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await params;
    const input = await readBoundedJson(request, 1024, () => new AccessError(413, message("Errors.checkTheSuppliedDetails")));
    return Response.json(await saveHomeFavorites(getDb(), user, tenantId, input), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
