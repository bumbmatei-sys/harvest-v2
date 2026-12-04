import { getDb } from "@/db/client";
import { errorResponse, searchParamsRecord, verifiedUser } from "@/server/http";
export const runtime = "nodejs";
import { AccessError } from "@/server/permissions";
import { message } from "@/i18n/messages";
import { parseTaskCalendarQuery } from "@/lib/crm-tasks";
import { listTaskCalendar } from "@/server/crm-tasks";
type Context = { params: Promise<{ tenantId: string }> };
/** Due tasks for `from`..`to` (days, at most 62), `project`, `scope` mine (default) or all. */
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await context.params;
    const query = parseTaskCalendarQuery(searchParamsRecord(request.url));
    if (!query.success) throw new AccessError(400, message("Errors.checkTheCalendarRange"), { reason: "invalid_range" });
    return Response.json(await listTaskCalendar(getDb(), user, tenantId, query.data), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
