import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { communitiesEnabled } from "@/server/communities-mode";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { noticeSwitches, setNoticeSwitch } from "@/server/notification-mutes";
import { AccessError } from "@/server/permissions";
import { readBoundedJson } from "@/server/request-json";

/** The signed-in person's switches for their own kinds of notice (their events). Never cached; changes are same-origin. Off with the personal app's notices. */
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  if (!communitiesEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request);
    return Response.json(await noticeSwitches(getDb(), user, null), { headers });
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  if (!communitiesEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    const input = await readBoundedJson(request, 512, () => new AccessError(413, message("Errors.checkTheSuppliedDetails")));
    return Response.json(await setNoticeSwitch(getDb(), user, null, input), { headers });
  } catch (error) { return errorResponse(error); }
}
