import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { enterCommunity } from "@/server/community-joining";
import { limitMemberInvitation } from "@/server/community-member-invites";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { readBoundedJson } from "@/server/request-json";

export const runtime = "nodejs";
export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  if (!communitiesEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { slug } = await context.params;
    const body = await readBoundedJson(request, 65_536);
    const db = getDb();
    if (body && typeof body === "object" && "invite" in body && typeof body.invite === "string" && body.invite.startsWith("m_")) {
      const limited = await limitMemberInvitation(db, user, "join");
      if (limited) return limited;
    }
    return Response.json(await enterCommunity(db, user, slug, body), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
