import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { getAuth } from "@/server/auth-instance";
import { errorResponse, verifyOrigin } from "@/server/http";
import { closeMinistry, keepMinistry, ownerClosingState } from "@/server/ministry-closing";
import { officeRouteDeps } from "@/server/office-gate";
import { AccessError } from "@/server/permissions";
import { readBoundedJson } from "@/server/request-json";

type Context = { params: Promise<{ tenantId: string }> };
const headers = { "Cache-Control": "private, no-store" };

async function signedIn(request: Request) {
  verifyOrigin(request);
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session?.user.emailVerified) throw new AccessError(401, message("Errors.signInToContinue"));
  return session;
}

/** The owner's screens around closing: whether the sign-in is recent, and after keeping it, what can be put back or linked again. */
export async function GET(request: Request, context: Context) {
  try {
    const session = await getAuth().api.getSession({ headers: request.headers });
    if (!session?.user.emailVerified) throw new AccessError(401, message("Errors.signInToContinue"));
    const { tenantId } = await context.params;
    return Response.json(await ownerClosingState(getDb(), session.user.id, tenantId, session.session.createdAt), { headers });
  } catch (error) { return errorResponse(error); }
}

/** "Close this ministry": the owner, a sign-in within 15 minutes and the ministry's name. */
export async function POST(request: Request, context: Context) {
  try {
    const session = await signedIn(request), { tenantId } = await context.params;
    const body = await readBoundedJson(request, 1_024, () => new AccessError(400, message("Errors.checkTheSuppliedDetails")));
    const office = officeRouteDeps();
    await closeMinistry(getDb(), session.user.id, tenantId, session.session.createdAt, body, new Date(), office && { provider: office.provider, credential: office.credential });
    return Response.json({ closing: true }, { headers });
  } catch (error) { return errorResponse(error); }
}

/** "Keep this ministry": the owner and a sign-in within 15 minutes. */
export async function DELETE(request: Request, context: Context) {
  try {
    const session = await signedIn(request), { tenantId } = await context.params;
    await keepMinistry(getDb(), session.user.id, tenantId, session.session.createdAt);
    return Response.json({ closing: false }, { headers });
  } catch (error) { return errorResponse(error); }
}
