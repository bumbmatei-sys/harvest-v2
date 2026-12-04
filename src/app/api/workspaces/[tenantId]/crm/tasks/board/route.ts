import { getDb } from "@/db/client";
import { errorResponse, searchParamsRecord, verifiedUser } from "@/server/http";
export const runtime = "nodejs";
import { AccessError } from "@/server/permissions";
import { message } from "@/i18n/messages";
import { parseTaskBoardQuery } from "@/lib/crm-tasks";
import { getTaskBoard } from "@/server/crm-tasks";
type Context = { params: Promise<{ tenantId: string }> };
/** The board: `{ columns: [{ status, tasks, total }] }` with the list filters; `project` scopes it to one project. */
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await context.params;
    const query = parseTaskBoardQuery(searchParamsRecord(request.url));
    if (!query.success) throw new AccessError(400, message("Errors.thisViewHasSettingsThatAreNoLongerValid"), { reason: "invalid_view" });
    return Response.json(await getTaskBoard(getDb(), user, tenantId, query.data), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
