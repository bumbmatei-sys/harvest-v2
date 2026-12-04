import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
export const runtime = "nodejs";
import { updateTaskProject } from "@/server/task-projects";
type Context = { params: Promise<{ tenantId: string; projectId: string }> };
/** Rename, colour, position, archive or restore, with `{ version }`. */
export async function PATCH(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, projectId } = await context.params;
    return Response.json(await updateTaskProject(getDb(), user, tenantId, projectId, await request.json()));
  } catch (error) { return errorResponse(error); }
}
