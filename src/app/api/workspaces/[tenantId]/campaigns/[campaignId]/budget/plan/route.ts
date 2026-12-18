import { getDb } from "@/db/client";
import { saveBudgetPlan } from "@/server/campaign-money";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; campaignId: string }> };

// Saves every plan line change in one transaction, version-checked: all or nothing.
export async function PUT(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, campaignId } = await context.params;
    return Response.json(await saveBudgetPlan(getDb(), user, tenantId, campaignId, await request.json()), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
