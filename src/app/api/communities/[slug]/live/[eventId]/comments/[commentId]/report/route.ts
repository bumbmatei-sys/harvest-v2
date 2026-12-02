import { communityLiveCommentsRoute, reportLiveComment } from "@/server/community-live-comments";

export const runtime = "nodejs";
export const POST = communityLiveCommentsRoute<{ slug: string; eventId: string; commentId: string }>(({ db, user, params, body }) =>
  reportLiveComment(db, user, params.slug, params.eventId, params.commentId, body), true);
