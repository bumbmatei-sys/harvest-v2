import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { writeReminder } from "@/server/personal-reminders";

const headers = { "Cache-Control": "private, no-store" };
/** The person's own reminders: create, mark done or not done, delete. Reads go through the calendar route. */
export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await writeReminder(getDb(), user, await request.json()), { headers });
  } catch (error) { return errorResponse(error); }
}
