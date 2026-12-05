import { communityLiveRoute, readLiveNotes } from "@/server/community-live";

export const runtime = "nodejs";
export const GET = communityLiveRoute<{ slug: string; eventId: string }>(({ db, user, params }) =>
  readLiveNotes(db, user, params.slug, params.eventId), { write: false });
