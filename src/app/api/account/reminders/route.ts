import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { writeReminder } from "@/server/personal-reminders";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { readPersonalJson } from "@/server/request-json";

const headers = { "Cache-Control": "private, no-store" };
/** The person's own reminders: create, mark done or not done, delete. Reads go through the calendar route. */
export async function POST(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await writeReminder(getDb(), user, await readPersonalJson(request)), { headers });
  } catch (error) { return errorResponse(error); }
}
