import { getDb } from "@/db/client";
import { changeCampaignReport, getCampaignReport } from "@/server/campaign-report";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; campaignId: string }> };
const headers = { "Cache-Control": "private, no-store" };

// The project's report: finished versions, and the one being written for those who may write it.
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId, campaignId } = await context.params;
    return Response.json(await getCampaignReport(getDb(), user, tenantId, campaignId), { headers });
  } catch (error) { return errorResponse(error); }
}
// Start, save, send to review, send back or finish ({ action, revision, summary }).
export async function POST(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, campaignId } = await context.params;
    return Response.json(await changeCampaignReport(getDb(), user, tenantId, campaignId, await request.json()), { headers });
  } catch (error) { return errorResponse(error); }
}
