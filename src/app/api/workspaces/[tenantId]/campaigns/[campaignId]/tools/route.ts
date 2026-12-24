import { getDb } from "@/db/client";
import { setCampaignTools } from "@/server/campaign-wizard";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";

export const runtime = "nodejs";
// Which tools the project's page shows: nothing is published, sent or deleted by turning one off.
export async function PUT(request: Request, context: { params: Promise<{ tenantId: string; campaignId: string }> }) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, campaignId } = await context.params;
    return Response.json(await setCampaignTools(getDb(), user, tenantId, campaignId, await request.json()), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
