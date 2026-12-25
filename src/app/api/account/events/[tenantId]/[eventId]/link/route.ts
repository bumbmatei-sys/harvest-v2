import { getDb } from "@/db/client";
import { eventsEnabled } from "@/server/events-mode";
import { errorResponse, verifiedUser } from "@/server/http";
import { myEventLink } from "@/server/my-events";

export const runtime = "nodejs";
/** The caller's own join link for an online event: null unless they are Going. */
export async function GET(request: Request, context: { params: Promise<{ tenantId: string; eventId: string }> }) {
  if (!eventsEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request), { tenantId, eventId } = await context.params;
    return Response.json({ link: await myEventLink(getDb(), user, tenantId, eventId) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
