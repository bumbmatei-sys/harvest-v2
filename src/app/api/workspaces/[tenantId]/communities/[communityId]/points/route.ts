import { createHash } from "node:crypto";
import { communityRoute } from "@/server/community-route";
import { leaderboardVisibilityMutation, readCommunityPoints, writeCommunityPoints } from "@/server/community-points";
import { chargeRateLimit, rateLimitResponse } from "@/server/request-rate-limit";

type Params = { tenantId: string; communityId: string };

export const GET = communityRoute<Params>(({ db, user, params, request }) =>
  readCommunityPoints(db, user, params.tenantId, params.communityId, new URL(request.url).searchParams.get("period") ?? undefined), { write: false });

let visibilityWrites = 0;
export const POST = communityRoute<Params>(async ({ db, user, params, body }) => {
  if (leaderboardVisibilityMutation.safeParse(body).success) {
    const key = createHash("sha256").update(user).digest("hex");
    const charge = await chargeRateLimit(db, "community-leaderboard-visibility:", key, 10, 60_000, Date.now(), ++visibilityWrites % 50 === 0);
    if (charge.limited) return rateLimitResponse(charge.retryAfter);
  }
  return writeCommunityPoints(db, user, params.tenantId, params.communityId, body);
}, { write: true });
