import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { personalCalendar } from "@/server/personal-calendar";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";

const headers = { "Cache-Control": "private, no-store" };
/** The person's own calendar between two days (at most 100): the events they are going to and their reminders. */
export async function GET(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request), url = new URL(request.url);
    return Response.json(await personalCalendar(getDb(), user, { from: url.searchParams.get("from") ?? "", to: url.searchParams.get("to") ?? "" }), { headers });
  } catch (error) { return errorResponse(error); }
}
