import { communityLiveCommentsRoute, listLiveComments, liveCommentCursor } from "@/server/community-live-comments";

export const runtime = "nodejs";
export const GET = communityLiveCommentsRoute<{ slug: string; eventId: string }>(({ db, user, params, request }) =>
  listLiveComments(db, user, params.slug, params.eventId, liveCommentCursor(request), true));
