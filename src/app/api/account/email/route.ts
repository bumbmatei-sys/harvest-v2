import { after } from "next/server";
import { getDb } from "@/db/client";
import { getAuth } from "@/server/auth-instance";
import { confirmEmailChange, requestEmailChange } from "@/server/account-email";
import { errorResponse, verifyOrigin } from "@/server/http";
import { message } from "@/i18n/messages";
import { AccessError } from "@/server/permissions";
import { readBoundedJson } from "@/server/request-json";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const bad = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"));

async function context(request: Request) {
  verifyOrigin(request);
  const auth = getAuth(), session = await auth.api.getSession({ headers: request.headers });
  if (!session) throw new AccessError(401, message("Errors.signInToContinue"));
  return { auth, session, body: await readBoundedJson(request, 1_024, bad) };
}

/** Sends a confirmation code to the new address. */
export async function POST(request: Request) {
  try {
    const { auth, session, body } = await context(request);
    return Response.json(await requestEmailChange(getDb(), session.user.id, session.session.createdAt, body, { ...auth.emailChange, later: after }), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}

/** Confirms the new address with the code. Other sessions end. */
export async function PUT(request: Request) {
  try {
    const { auth, session, body } = await context(request);
    return Response.json(await confirmEmailChange(getDb(), session.user.id, session.session.createdAt, session.session.id, body, { ...auth.emailChange, later: after }), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
