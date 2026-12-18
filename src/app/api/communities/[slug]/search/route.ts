import { searchCommunity } from "@/server/community-search";
import { communityRoute } from "@/server/community-route";
export const runtime = "nodejs";
// Phones: the community search sheet. A member-scoped read over products, channels, forum, events and members.
export const GET = communityRoute<{ slug: string }>(({ db, user, params, request }) => searchCommunity(db, user, params.slug, new URL(request.url).searchParams.get("q") ?? ""), { write: false });
