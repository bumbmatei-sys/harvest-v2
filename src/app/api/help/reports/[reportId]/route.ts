import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { readBoundedJson } from "@/server/request-json";
import { myReport, replyToReport } from "@/server/help";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
type Context = { params: Promise<{ reportId: string }> };

export async function GET(request: Request, context: Context) {
  try { return Response.json(await myReport(getDb(), await verifiedUser(request), (await context.params).reportId), { headers: noStore }); } catch (error) { return errorResponse(error); }
}
/** A further message from the sender. */
export async function POST(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { reportId } = await context.params;
    return Response.json(await replyToReport(getDb(), user, reportId, await readBoundedJson(request, 32 * 1024)), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
