import { eventsRoute } from "@/server/events";
import { communityReplay } from "@/server/community-extras";

export const runtime = "nodejs";
type Params = { slug: string; eventId: string };
export const GET = eventsRoute<Params>(({ db, user, params }) =>
  communityReplay(db, user, params.slug, params.eventId), { write: false });
export const PUT = eventsRoute<Params>(({ db, user, params, body }) =>
  communityReplay(db, user, params.slug, params.eventId, { body }), { write: true, maxJsonBytes: 8192 });
