import { getDb } from "@/db/client";
import { getMoneyTransactions } from "@/server/campaign-money";
import { errorResponse, verifiedUser } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; campaignId: string }> };

// A project's gifts and expenses (voided expenses flagged) for the Finance and Project budget screen. Owners and admins only.
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId, campaignId } = await context.params;
    return Response.json(await getMoneyTransactions(getDb(), user, tenantId, campaignId), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
