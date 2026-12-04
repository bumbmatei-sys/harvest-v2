import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
export const runtime = "nodejs";
import { moveTask } from "@/server/crm-tasks";
type Context = { params: Promise<{ tenantId: string; taskId: string }> };
/** Board drag and keyboard move: `{ status, index?, version }`. */
export async function POST(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, taskId } = await context.params;
    return Response.json(await moveTask(getDb(), user, tenantId, taskId, await request.json()));
  } catch (error) { return errorResponse(error); }
}
