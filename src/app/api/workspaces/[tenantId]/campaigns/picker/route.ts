import { getDb } from "@/db/client";
import { pickCampaigns } from "@/server/campaigns";
import { errorResponse, verifiedUser } from "@/server/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try {
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json(await pickCampaigns(getDb(), user, tenantId, new URL(request.url).searchParams.get("q")), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
