import { getDb } from "@/db/client";
import { listMinistryConnectResponses } from "@/server/connect-ministry";
import { errorResponse, verifiedUser } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };

// Ministry-wide response metadata for owners/admins (HC-DEC2 visibility). Every other role, and anyone outside the ministry, gets
// the same 403; each allowed page is audited with a count only. limit/cursor as the per-campaign read; status: pending|associated.
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await context.params;
    const query = new URL(request.url).searchParams, limit = query.get("limit");
    if (limit !== null && !/^\d{1,9}$/.test(limit)) throw new SyntaxError();
    return Response.json(await listMinistryConnectResponses(getDb(), user, tenantId, { limit: limit === null ? undefined : Number(limit),
      cursor: query.get("cursor") ?? undefined, status: (query.get("status") ?? undefined) as never }), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
