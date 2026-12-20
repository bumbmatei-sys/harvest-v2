import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { AccessError } from "@/server/permissions";
import { getPersonalHome, savePersonalHome } from "@/server/personal-home";
import { readBoundedJson } from "@/server/request-json";

/** The signed-in person's own personal-app Home preferences: pinned apps and collapsed groups. Same-origin writes, never cached. */
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try { return Response.json(await getPersonalHome(getDb(), await verifiedUser(request)), { headers }); } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    const input = await readBoundedJson(request, 1024, () => new AccessError(413, message("Errors.checkTheSuppliedDetails")));
    return Response.json(await savePersonalHome(getDb(), user, input), { headers });
  } catch (error) { return errorResponse(error); }
}
