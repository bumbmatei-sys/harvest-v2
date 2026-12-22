import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
export const runtime = "nodejs";
import { undoCompletion } from "@/server/crm-tasks";
type Context = { params: Promise<{ tenantId: string; taskId: string }> };
/** Undo of a completion: `{ status, version, nextTaskId? }`, all or nothing. */
export async function POST(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, taskId } = await context.params;
    return Response.json(await undoCompletion(getDb(), user, tenantId, taskId, await request.json()));
  } catch (error) { return errorResponse(error); }
}
