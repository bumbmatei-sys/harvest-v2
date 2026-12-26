import { getDb } from "@/db/client";
import { getAutomaticSteps, runAutomaticSteps, setAutomaticStep, stopAutomaticSteps } from "@/server/automatic-steps";
import { automaticWords } from "@/server/automatic-words";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };
type Run = (user: string, tenantId: string, request: Request) => Promise<unknown>;
const answer = (write: boolean, run: Run) => async (request: Request, context: Context) => {
  try {
    if (write) verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json(await run(user, tenantId, request), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
};

// Owners and admins only, decided in the server functions.
export const GET = answer(false, (user, tenantId) => getAutomaticSteps(getDb(), user, tenantId));
export const PUT = answer(true, async (user, tenantId, request) => setAutomaticStep(getDb(), user, tenantId, await request.json()));
export const DELETE = answer(true, (user, tenantId) => stopAutomaticSteps(getDb(), user, tenantId));
/** Makes what is due, then answers the screen's state. */
export const POST = answer(true, async (user, tenantId) => {
  await runAutomaticSteps(getDb(), user, tenantId, automaticWords);
  return getAutomaticSteps(getDb(), user, tenantId);
});
