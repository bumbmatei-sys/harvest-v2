import { communityLiveControlRoute, getLiveControlRoom } from "@/server/community-live-control";

export const runtime = "nodejs";
export const GET = communityLiveControlRoute<{ slug: string }>(({ db, user, params }) => getLiveControlRoom(db, user, params.slug));
