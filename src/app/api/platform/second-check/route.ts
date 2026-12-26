import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { getAuth } from "@/server/auth-instance";
import { errorResponse, verifyOrigin } from "@/server/http";
import { AccessError } from "@/server/permissions";
import { secondCheckAction, secondCheckState, type StaffIdentity } from "@/server/platform/second-check";
import { secondCheckNeeded, staffError } from "@/server/platform/require-staff";
import { staffRole } from "@/server/platform/staff";
import { readBoundedJson } from "@/server/request-json";

// Setting up and passing the second check. Staff only: everyone else gets the neutral 404 of an unknown address.
const headers = { "Cache-Control": "private, no-store" };
async function answer(request: Request, run: (me: StaffIdentity) => Promise<unknown>) {
  try {
    const session = await getAuth().api.getSession({ headers: request.headers });
    if (!session || !(await staffRole(getDb(), session.user.id))) throw new AccessError(404, message("Errors.workspaceUnavailable"));
    return Response.json(await run({ userId: session.user.id, sessionId: session.session.id, email: session.user.email }), { headers });
  } catch (error) {
    // Here "second check required" means a change that needs a sign-in from the last 15 minutes.
    const mapped = staffError(error);
    const response = errorResponse(mapped instanceof AccessError && mapped.status === 401 ? Object.assign(secondCheckNeeded(), { details: { code: "SIGN_IN_AGAIN" } }) : mapped);
    Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
    return response;
  }
}
export const GET = (request: Request) => answer(request, me => secondCheckState(getDb(), me));
export const POST = (request: Request) => answer(request, async me => {
  verifyOrigin(request);
  return secondCheckAction(getDb(), me, await readBoundedJson(request, 16_384, () => new AccessError(400, message("Errors.checkTheSuppliedDetails"))));
});
