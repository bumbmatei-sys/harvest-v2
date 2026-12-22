import { getDb } from "@/db/client";
import { setCampaignArchived } from "@/server/campaign-wizard";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";

export const runtime = "nodejs";
// Archive or restore a project. Nothing is deleted, published or sent.
export async function POST(request: Request, context: { params: Promise<{ tenantId: string; campaignId: string }> }) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, campaignId } = await context.params;
    return Response.json(await setCampaignArchived(getDb(), user, tenantId, campaignId, await request.json()), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
