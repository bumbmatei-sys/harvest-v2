import { getDb } from "@/db/client";
import { getAuth } from "@/server/auth-instance";
import { message } from "@/i18n/messages";
import { listDevices, signOutDevices } from "@/server/account-devices";
import { errorResponse, verifyOrigin } from "@/server/http";
import { AccessError } from "@/server/permissions";
import { readPersonalJson } from "@/server/request-json";

const headers = { "Cache-Control": "private, no-store" };
function failure(error: unknown) {
  const response = errorResponse(error);
  response.headers.set("Cache-Control", headers["Cache-Control"]);
  return response;
}
async function current(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) throw new AccessError(401, message("Errors.signInToContinue"));
  return { userId: session.user.id, sessionId: session.session.id };
}

export async function GET(request: Request) {
  try {
    const { userId, sessionId } = await current(request);
    return Response.json({ devices: await listDevices(getDb(), userId, sessionId) }, { headers });
  } catch (error) { return failure(error); }
}

export async function DELETE(request: Request) {
  try {
    verifyOrigin(request);
    const { userId, sessionId } = await current(request);
    await signOutDevices(getDb(), userId, sessionId, await readPersonalJson(request));
    return Response.json({ ok: true }, { headers });
  } catch (error) { return failure(error); }
}
