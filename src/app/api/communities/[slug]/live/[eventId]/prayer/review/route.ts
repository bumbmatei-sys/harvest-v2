import { listLivePrayers, livePrayerRoute } from "@/server/community-live-prayer";

export const runtime = "nodejs";
export const GET = livePrayerRoute<{ slug: string; eventId: string }>(({ db, user, params, request }) =>
  listLivePrayers(db, user, params.slug, params.eventId, new URL(request.url).searchParams.get("after"), true));
