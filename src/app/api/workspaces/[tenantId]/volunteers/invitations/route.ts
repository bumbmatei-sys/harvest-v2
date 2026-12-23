import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { changeServingInvitation, inviteToServe, listServingInvitations } from "@/server/serving";

type Context = { params: Promise<{ tenantId: string }> };
const headers = { "Cache-Control": "private, no-store" };

// A team's invitations (?roleId=). Leaders only.
export async function GET(request: Request, { params }: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await params;
    return Response.json(await listServingInvitations(getDb(), user, tenantId, new URL(request.url).searchParams.get("roleId")), { headers });
  } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await params;
    return Response.json(await inviteToServe(getDb(), user, tenantId, await request.json()), { headers });
  } catch (error) { return errorResponse(error); }
}
// Resend or withdraw ({ action, id }).
export async function PUT(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await params;
    return Response.json(await changeServingInvitation(getDb(), user, tenantId, await request.json()), { headers });
  } catch (error) { return errorResponse(error); }
}
