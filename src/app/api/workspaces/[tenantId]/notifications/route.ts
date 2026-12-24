import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { ministryFeed, readMinistryFeed } from "@/server/notification-feed";
import { AccessError } from "@/server/permissions";
import { readBoundedJson } from "@/server/request-json";

/** The signed-in person's notifications in this ministry. Never cached; marking read is same-origin. */
export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, { params }: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await params;
    return Response.json(await ministryFeed(getDb(), user, tenantId), { headers });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await params;
    const input = await readBoundedJson(request, 512, () => new AccessError(413, message("Errors.checkTheSuppliedDetails")));
    return Response.json(await readMinistryFeed(getDb(), user, tenantId, input), { headers });
  } catch (error) { return errorResponse(error); }
}
