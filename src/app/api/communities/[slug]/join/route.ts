import { enterCommunity } from "@/server/community-joining";
import { limitMemberInvitation } from "@/server/community-member-invites";
import { communityRoute } from "@/server/community-route";

export const runtime = "nodejs";
export const POST = communityRoute<{ slug: string }>(async ({ db, user, params, body }) => {
  if (body && typeof body === "object" && "invite" in body && typeof body.invite === "string" && body.invite.startsWith("m_")) {
    const limited = await limitMemberInvitation(db, user, "join");
    if (limited) return limited;
  }
  return enterCommunity(db, user, params.slug, body);
}, { write: true, maxJsonBytes: 65_536 });
