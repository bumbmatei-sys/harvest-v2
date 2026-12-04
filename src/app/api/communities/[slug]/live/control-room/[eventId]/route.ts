import { actInLiveControlRoom, communityLiveControlRoute, getLiveControlRoom } from "@/server/community-live-control";

export const runtime = "nodejs";
export const GET = communityLiveControlRoute<{ slug: string; eventId: string }>(({ db, user, params }) =>
  getLiveControlRoom(db, user, params.slug, params.eventId));
export const POST = communityLiveControlRoute<{ slug: string; eventId: string }>(({ db, user, params, body }) =>
  actInLiveControlRoom(db, user, params.slug, params.eventId, body), true);
