import { getDb } from "@/db/client";
import { errorResponse, searchParamsRecord, verifiedUser, verifyOrigin } from "@/server/http";
export const runtime = "nodejs";
import { createTaskProject, listTaskProjects } from "@/server/task-projects";
type Context = { params: Promise<{ tenantId: string }> };
/** Active projects with open and done counts (`archived=1` for archived ones). */
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json(await listTaskProjects(getDb(), user, tenantId, searchParamsRecord(request.url)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
/** `{ name, color? }`. */
export async function POST(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json(await createTaskProject(getDb(), user, tenantId, await request.json()), { status: 201 });
  } catch (error) { return errorResponse(error); }
}
