import { saveComment } from "@/server/community-forum";
import { communityRoute } from "@/server/community-route";
export const runtime = "nodejs";
export const POST = communityRoute<{ slug: string; postId: string }>(({ db, user, params, body, request }) => saveComment(db, user, params.slug, params.postId, body, undefined, request.headers.get("Idempotency-Key")), { write: true });
