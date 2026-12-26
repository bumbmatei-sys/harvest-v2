import { getDb } from "@/db/client";
import { updateWorkspacePeopleFeatures, workspacePeopleFeatures } from "@/server/workspaces";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
export const runtime = "nodejs";
export async function GET(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try {
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json(await workspacePeopleFeatures(getDb(), user, tenantId), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
export async function PATCH(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json(await updateWorkspacePeopleFeatures(getDb(), user, tenantId, await request.json()));
  } catch (error) { return errorResponse(error); }
}
