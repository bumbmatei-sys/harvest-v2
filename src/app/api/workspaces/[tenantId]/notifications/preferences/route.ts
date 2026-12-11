import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { getNotificationAreaPreferences, updateNotificationAreaPreferences } from "@/server/notification-area-preferences";
import { readBoundedJson } from "@/server/request-json";
import { message } from "@/i18n/messages";
import { AccessError } from "@/server/permissions";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, { params }: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await params;
    return Response.json(await getNotificationAreaPreferences(getDb(), user, tenantId), { headers });
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await params;
    const input = await readBoundedJson(request, 2048, () => new AccessError(413, message("Errors.checkTheSuppliedDetails")));
    return Response.json(await updateNotificationAreaPreferences(getDb(), user, tenantId, input), { headers });
  } catch (error) { return errorResponse(error); }
}
