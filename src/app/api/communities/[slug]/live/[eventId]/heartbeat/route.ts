import { communityLiveRoute, recordLiveHeartbeat } from "@/server/community-live";

export const runtime = "nodejs";

export const POST = communityLiveRoute<{ slug: string; eventId: string }>(
  ({ db, user, params }) => recordLiveHeartbeat(db, user, params.slug, params.eventId),
  { write: true, maxJsonBytes: 256 },
);
