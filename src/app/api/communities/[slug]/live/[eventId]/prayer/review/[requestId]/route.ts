import { livePrayerRoute, updateLivePrayer } from "@/server/community-live-prayer";

export const runtime = "nodejs";
export const PATCH = livePrayerRoute<{ slug: string; eventId: string; requestId: string }>(({ db, user, params, body }) =>
  updateLivePrayer(db, user, params.slug, params.eventId, params.requestId, body), true);
