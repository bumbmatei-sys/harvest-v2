import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { noticeSwitches, setNoticeSwitch } from "@/server/notification-mutes";
import { AccessError } from "@/server/permissions";
import { readBoundedJson } from "@/server/request-json";

/** My switches per kind of notice in this ministry, with my own kinds beside them. Never cached; changes are same-origin. */
export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, { params }: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await params;
    return Response.json(await noticeSwitches(getDb(), user, tenantId), { headers });
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await params;
    const input = await readBoundedJson(request, 512, () => new AccessError(413, message("Errors.checkTheSuppliedDetails")));
    return Response.json(await setNoticeSwitch(getDb(), user, tenantId, input), { headers });
  } catch (error) { return errorResponse(error); }
}
