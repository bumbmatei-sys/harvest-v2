import { communityLiveRoute, publishLiveNotes, readLiveNotes } from "@/server/community-live";

export const runtime = "nodejs";
type Params = { slug: string; eventId: string };
export const GET = communityLiveRoute<Params>(({ db, user, params }) =>
  readLiveNotes(db, user, params.slug, params.eventId, true), { write: false });
export const POST = communityLiveRoute<Params>(({ db, user, params, body }) =>
  publishLiveNotes(db, user, params.slug, params.eventId, body), { write: true });
