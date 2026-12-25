import { getDb } from "@/db/client";
import { askFollowUpOffer } from "@/server/follow-up-offers";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; caseId: string }> };

/** { kind, targetId } asks the person of this case whether they would like it. Owner/admin, or the assigned member; nothing is sent. */
export async function POST(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, caseId } = await context.params;
    return Response.json(await askFollowUpOffer(getDb(), user, tenantId, caseId, await request.json()), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
