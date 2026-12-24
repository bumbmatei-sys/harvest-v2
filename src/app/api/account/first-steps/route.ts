import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { personalFirstStepsHidden, setPersonalFirstStepsHidden } from "@/server/personal-first-steps";
import { readPersonalJson } from "@/server/request-json";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
/** Whether Settings offers to bring the personal "First steps" back. */
export async function GET(request: Request) {
  try { return Response.json({ hidden: await personalFirstStepsHidden(getDb(), await verifiedUser(request)) }, { headers }); }
  catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request) {
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request);
    return Response.json(await setPersonalFirstStepsHidden(getDb(), userId, await readPersonalJson(request)), { headers });
  } catch (error) { return errorResponse(error); }
}
