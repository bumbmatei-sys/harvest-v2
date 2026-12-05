import { createHash } from "node:crypto";
import { communityRoute } from "@/server/community-route";
import { leaderboardVisibilityMutation, readActivityDays, readCommunityPoints, readPointsSummary, writeCommunityPoints } from "@/server/community-points";
import { chargeRateLimit, rateLimitResponse } from "@/server/request-rate-limit";

type Params = { tenantId: string; communityId: string };

export const GET = communityRoute<Params>(({ db, user, params, request }) => {
  const query = new URL(request.url).searchParams, view = query.get("view");
  if (view === "summary") return readPointsSummary(db, user, params.tenantId, params.communityId);
  if (view === "days") return readActivityDays(db, user, params.tenantId, params.communityId, { scope: query.get("scope"), ...(query.get("userId") ? { userId: query.get("userId") } : {}) });
  return readCommunityPoints(db, user, params.tenantId, params.communityId, query.get("period") ?? undefined);
}, { write: false });

let visibilityWrites = 0;
export const POST = communityRoute<Params>(async ({ db, user, params, body }) => {
  if (leaderboardVisibilityMutation.safeParse(body).success) {
    const key = createHash("sha256").update(user).digest("hex");
    const charge = await chargeRateLimit(db, "community-leaderboard-visibility:", key, 10, 60_000, Date.now(), ++visibilityWrites % 50 === 0);
    if (charge.limited) return rateLimitResponse(charge.retryAfter);
  }
  return writeCommunityPoints(db, user, params.tenantId, params.communityId, body);
}, { write: true });
