import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { deleteFile, fileUses } from "@/server/files/service";
export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; fileId: string }> };
const fresh = { headers: { "Cache-Control": "private, no-store" } };
/** Where the file is used, asked before the delete is confirmed. */
export async function GET(request: Request, context: Context) {
  try {
    const userId = await verifiedUser(request), { tenantId, fileId } = await context.params;
    return Response.json(await fileUses(getDb(), userId, tenantId, fileId), fresh);
  } catch (error) { return errorResponse(error); }
}
export async function DELETE(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request), { tenantId, fileId } = await context.params;
    return Response.json(await deleteFile(getDb(), userId, tenantId, fileId), fresh);
  } catch (error) { return errorResponse(error); }
}
