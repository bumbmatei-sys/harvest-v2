import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { listMyEvents } from "@/server/my-events";
import { eventsEnabled } from "@/server/events-mode";

const headers = { "Cache-Control": "private, no-store" };
/** The person's own event registrations in every ministry. */
export async function GET(request: Request) {
  if (!eventsEnabled()) return new Response(null, { status: 404 });
  try {
    const events = await listMyEvents(getDb(), await verifiedUser(request));
    return events === undefined ? new Response(null, { status: 404 }) : Response.json({ events }, { headers });
  } catch (error) { return errorResponse(error); }
}
