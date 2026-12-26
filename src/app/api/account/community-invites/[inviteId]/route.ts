import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { declineMyInvite } from "@/server/community-joining";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { readPersonalJson } from "@/server/request-json";
export const runtime = "nodejs";
// The invited person declines their own invitation (the definer matches their verified address).
export async function DELETE(request: Request, context: { params: Promise<{ inviteId: string }> }) {
  if (!communitiesEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { inviteId } = await context.params;
    return Response.json(await declineMyInvite(getDb(), user, inviteId, await readPersonalJson(request)));
  } catch (error) { return errorResponse(error); }
}
