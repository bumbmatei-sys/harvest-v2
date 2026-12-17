import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { getMinistryUsage } from "@/server/plans";

/** The open ministry's plan and every meter's usage (Settings > Plan and usage; owners only, plan:read). Reads refuse nothing; never cached. */
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  try {
    const user = await verifiedUser(request), { tenantId } = await params;
    return Response.json(await getMinistryUsage(getDb(), user, tenantId), { headers });
  } catch (error) { return errorResponse(error); }
}
