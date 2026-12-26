import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { getAuth } from "@/server/auth-instance";
import { errorResponse, verifyOrigin } from "@/server/http";
import { restoreEventAfterClosing } from "@/server/ministry-closing";
import { AccessError } from "@/server/permissions";

type Context = { params: Promise<{ tenantId: string; eventId: string }> };

/** "Put this event back": the owner, after keeping a ministry that was closing. */
export async function POST(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const session = await getAuth().api.getSession({ headers: request.headers });
    if (!session?.user.emailVerified) throw new AccessError(401, message("Errors.signInToContinue"));
    const { tenantId, eventId } = await context.params;
    await restoreEventAfterClosing(getDb(), session.user.id, tenantId, eventId);
    return Response.json({ restored: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
