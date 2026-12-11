import { communityRoute } from "@/server/community-route";
import { ownJoinAnswers } from "@/server/community-extras";

export const runtime = "nodejs";
export const GET = communityRoute<{ slug: string }>(({ db, user, params }) =>
  ownJoinAnswers(db, user, params.slug), { write: false });
