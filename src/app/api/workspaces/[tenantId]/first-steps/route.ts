import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { changeFirstSteps, firstStepsSettings } from "@/server/first-steps";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
/** What Settings offers for the card. */
export async function GET(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try {
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json(await firstStepsSettings(getDb(), user, tenantId), { headers });
  } catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json(await changeFirstSteps(getDb(), user, tenantId, await request.json()), { headers });
  } catch (error) { return errorResponse(error); }
}
