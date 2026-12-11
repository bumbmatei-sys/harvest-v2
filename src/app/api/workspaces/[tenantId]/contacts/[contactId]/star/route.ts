import { getDb } from "@/db/client";
import { setContactStar } from "@/server/crm-stars";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; contactId: string }> };
const headers = { "Cache-Control": "private, no-store" };

/** 0194: star ({ starred: true }) or unstar one person for the signed-in member only. Anyone who may read people may star them. */
export async function PUT(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, contactId } = await params;
    return Response.json(await setContactStar(getDb(), user, tenantId, contactId, await request.json()), { headers });
  } catch (error) { return errorResponse(error); }
}
