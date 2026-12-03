import { communityLiveCommentsRoute, listLiveComments, liveCommentCursor, postLiveComment } from "@/server/community-live-comments";

export const runtime = "nodejs";
type Params = { slug: string; eventId: string };
export const GET = communityLiveCommentsRoute<Params>(({ db, user, params, request }) =>
  listLiveComments(db, user, params.slug, params.eventId, liveCommentCursor(request)));
export const POST = communityLiveCommentsRoute<Params>(({ db, user, params, body }) =>
  postLiveComment(db, user, params.slug, params.eventId, body), true);
