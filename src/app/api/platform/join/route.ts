import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { getAuth } from "@/server/auth-instance";
import { errorResponse, verifyOrigin } from "@/server/http";
import { AccessError } from "@/server/permissions";
import { teamAccept } from "@/server/platform/team";
import { teamBody } from "@/server/platform/team-http";

// Accepting an invitation to the Harvest team: signed in with the invited, verified address. Every refusal is the same neutral 404.
export async function POST(request: Request) {
  let response: Response;
  try {
    verifyOrigin(request);
    const session = await getAuth().api.getSession({ headers: request.headers });
    if (!session) throw new AccessError(401, message("Errors.signInToContinue"));
    const body = await teamBody(request) as { invite?: unknown };
    response = Response.json(await teamAccept(getDb(), { userId: session.user.id, sessionId: session.session.id }, typeof body?.invite === "string" ? body.invite : ""));
  } catch (error) { response = errorResponse(error); }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
