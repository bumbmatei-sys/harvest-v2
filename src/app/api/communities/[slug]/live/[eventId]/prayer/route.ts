import { listLivePrayers, livePrayerRoute, submitLivePrayer } from "@/server/community-live-prayer";

export const runtime = "nodejs";
type Params = { slug: string; eventId: string };
export const POST = livePrayerRoute<Params>(({ db, user, params, body, request }) =>
  submitLivePrayer(db, user, params.slug, params.eventId, body, request.headers.get("Idempotency-Key")), true);
export const GET = livePrayerRoute<Params>(({ db, user, params, request }) =>
  listLivePrayers(db, user, params.slug, params.eventId, new URL(request.url).searchParams.get("after"), false));
