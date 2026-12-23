import { getDb } from "@/db/client";
import { setContactKinds } from "@/server/contacts";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
export const runtime = "nodejs";
/** Bulk "Set kind" from the People list. The server function checks contacts:write. */
export async function POST(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json(await setContactKinds(getDb(), user, tenantId, await request.json()));
  } catch (error) { return errorResponse(error); }
}
