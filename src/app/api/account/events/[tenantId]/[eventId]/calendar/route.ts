import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { myEventCalendarFile } from "@/server/my-events";

export async function GET(request: Request, context: { params: Promise<{ tenantId: string; eventId: string }> }) {
  try {
    const user = await verifiedUser(request), { tenantId, eventId } = await context.params;
    return await myEventCalendarFile(getDb(), user, tenantId, eventId);
  } catch (error) { return errorResponse(error); }
}
