import { getDb } from "@/db/client";
import { ministryActivity } from "@/server/home-activity";
import { errorResponse, verifiedUser } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };

/** The next page of the ministry activity feed (Home › Activity "See more"): `?cursor=` from the previous page's `next`. */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await verifiedUser(request);
    const { tenantId } = await context.params;
    const cursor = new URL(request.url).searchParams.get("cursor");
    return Response.json(await ministryActivity(getDb(), actor, tenantId, { cursor }), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
