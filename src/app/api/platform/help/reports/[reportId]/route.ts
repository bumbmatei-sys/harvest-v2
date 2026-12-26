import { errorResponse } from "@/server/http";
import { requireStaff } from "@/server/platform/require-staff";
import { readBoundedJson } from "@/server/request-json";
import { staffAnswer, staffReport } from "@/server/help-staff";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
type Context = { params: Promise<{ reportId: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const gate = await requireStaff(request, "answer");
    return Response.json(await gate.run(async () => staffReport(gate.db, gate.user, (await context.params).reportId)), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
/** An answer, a change of state, or both. */
export async function POST(request: Request, context: Context) {
  try {
    const gate = await requireStaff(request, "answer");
    return Response.json(await gate.run(async () => staffAnswer(gate.db, gate.user, (await context.params).reportId, await readBoundedJson(request, 32 * 1024))), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
