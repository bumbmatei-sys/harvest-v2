import { communityLiveRoute } from "@/server/community-live";
import { liveDonationLink } from "@/server/community-live-donation";

export const runtime = "nodejs";
type Params = { slug: string; eventId: string };
export const GET = communityLiveRoute<Params>(({ db, user, params }) =>
  liveDonationLink(db, user, params.slug, params.eventId), { write: false });
export const PUT = communityLiveRoute<Params>(({ db, user, params, body }) =>
  liveDonationLink(db, user, params.slug, params.eventId, { body }), { write: true, maxJsonBytes: 4096 });
