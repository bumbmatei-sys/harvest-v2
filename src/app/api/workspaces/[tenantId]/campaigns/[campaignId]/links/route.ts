import { getDb } from "@/db/client";
import { campaignLinkCandidates, changeCampaignLink, listCampaignLinks } from "@/server/campaign-links";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; campaignId: string }> };
const headers = { "Cache-Control": "private, no-store" };

// Project links: the linked records this person can see; with ?kind=, the records of that kind they could still add.
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId, campaignId } = await context.params, query = new URL(request.url).searchParams;
    const kind = query.get("kind");
    const data = kind ? { targets: await campaignLinkCandidates(getDb(), user, tenantId, campaignId, { kind, q: query.get("q") ?? "" }) }
      : await listCampaignLinks(getDb(), user, tenantId, campaignId);
    return Response.json(data, { headers });
  } catch (error) { return errorResponse(error); }
}
// Adds or removes one link ({ kind, targetId, linked }). The linked record is never changed.
export async function PUT(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, campaignId } = await context.params;
    return Response.json(await changeCampaignLink(getDb(), user, tenantId, campaignId, await request.json()), { headers });
  } catch (error) { return errorResponse(error); }
}
