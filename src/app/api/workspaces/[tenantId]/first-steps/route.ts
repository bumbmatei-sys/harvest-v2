import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { firstStepsHidden, setFirstStepsHidden } from "@/server/first-steps";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
/** Whether Settings offers to bring the card back. */
export async function GET(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try {
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json({ hidden: await firstStepsHidden(getDb(), user, tenantId) }, { headers });
  } catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json(await setFirstStepsHidden(getDb(), user, tenantId, await request.json()), { headers });
  } catch (error) { return errorResponse(error); }
}
