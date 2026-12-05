import { communityRoute } from "@/server/community-route";
import { readActivityDays, readCommunityPoints, readPointsSummary, writeCommunityPoints } from "@/server/community-points";

type Params = { tenantId: string; communityId: string };

export const GET = communityRoute<Params>(({ db, user, params, request }) => {
  const query = new URL(request.url).searchParams, view = query.get("view");
  if (view === "summary") return readPointsSummary(db, user, params.tenantId, params.communityId);
  if (view === "days") return readActivityDays(db, user, params.tenantId, params.communityId, { scope: query.get("scope"), ...(query.get("userId") ? { userId: query.get("userId") } : {}) });
  return readCommunityPoints(db, user, params.tenantId, params.communityId, query.get("period") ?? undefined);
}, { write: false });

export const POST = communityRoute<Params>(({ db, user, params, body }) =>
  writeCommunityPoints(db, user, params.tenantId, params.communityId, body), { write: true });
