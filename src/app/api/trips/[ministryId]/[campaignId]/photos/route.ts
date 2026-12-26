import { getDb } from "@/db/client";
import { teamLimits } from "@/lib/blog-team";
import { addTeamPhoto, teamAlbum } from "@/server/blog-team";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { readBoundedBytes } from "@/server/request-json";
import { chargeRateLimit, rateLimitResponse } from "@/server/request-rate-limit";

export const runtime = "nodejs";
type Context = { params: Promise<{ ministryId: string; campaignId: string }> };
const noStore = { "Cache-Control": "private, no-store" };

/** A trip's album as a person on its team sees it: their own photos only. */
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { ministryId, campaignId } = await context.params;
    return Response.json(await teamAlbum(getDb(), user, ministryId, campaignId), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
/** One photo, as the raw request body. Sixty a minute a person. */
export async function POST(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), db = getDb(), { ministryId, campaignId } = await context.params;
    const charge = await chargeRateLimit(db, "blog-team:", user, 60, 60_000, Date.now(), Math.random() < 0.02);
    if (charge.limited) return rateLimitResponse(charge.retryAfter);
    return Response.json(await addTeamPhoto(db, user, ministryId, campaignId, await readBoundedBytes(request, teamLimits.bytes)), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
