import { throttleExport } from "@/server/export-limit";
import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { csvResponse } from "@/server/csv-response";
import { errorResponse, verifiedUser } from "@/server/http";
import { exportEvents, exportFormAnswers, exportMeetings, exportProjects } from "@/server/ministry-exports";
import { AccessError } from "@/server/permissions";

export const runtime = "nodejs";
const files = new Map([["projects", exportProjects], ["events", exportEvents], ["form-answers", exportFormAnswers], ["meetings", exportMeetings]]);

/** GET one of Data and security's CSV files. Each checks its own screen's permission. */
export async function GET(request: Request, context: { params: Promise<{ tenantId: string; kind: string }> }) {
  try {
    const user = await verifiedUser(request), { tenantId, kind } = await context.params;
    const make = files.get(kind);
    if (!make) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    const limited = await throttleExport(user);
    if (limited) return limited;
    const file = await make(getDb(), user, tenantId);
    return csvResponse(file.fileName, file.body);
  } catch (error) { return errorResponse(error); }
}
