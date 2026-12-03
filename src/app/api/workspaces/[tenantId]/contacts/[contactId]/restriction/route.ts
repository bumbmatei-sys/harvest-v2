import { getDb } from "@/db/client";
import { getContactRestriction, setContactRestriction } from "@/server/crm-restrictions";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; contactId: string }> };
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, { params }: Context) {
  try {
    const user = await verifiedUser(request), { tenantId, contactId } = await params;
    return Response.json(await getContactRestriction(getDb(), user, tenantId, contactId), { headers });
  } catch (error) { return errorResponse(error); }
}

/** Art. 18: mark ({ restricted: true }) or unmark the person. Owner/admin only; audited. */
export async function PUT(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, contactId } = await params;
    return Response.json(await setContactRestriction(getDb(), user, tenantId, contactId, await request.json()), { headers });
  } catch (error) { return errorResponse(error); }
}
