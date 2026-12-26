import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { blogHeart } from "@/server/blog";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { AccessError } from "@/server/permissions";
import { chargeRateLimit, rateLimitResponse } from "@/server/request-rate-limit";

export const runtime = "nodejs";
type Context = { params: Promise<{ handle: string; slug: string }> };
const noStore = { "Cache-Control": "private, no-store" };

/** A signed-in reader gives a heart or takes it back. Thirty taps a minute a person. */
async function tap(request: Request, context: Context, on: boolean) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), db = getDb(), { handle, slug } = await context.params;
    const charge = await chargeRateLimit(db, "blog-heart:", user, 30, 60_000, Date.now(), Math.random() < 0.02);
    if (charge.limited) return rateLimitResponse(charge.retryAfter);
    const hearts = await blogHeart(db, handle, slug, user, on);
    if (!hearts) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    return Response.json(hearts, { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request, context: Context) { return tap(request, context, true); }
export async function DELETE(request: Request, context: Context) { return tap(request, context, false); }
