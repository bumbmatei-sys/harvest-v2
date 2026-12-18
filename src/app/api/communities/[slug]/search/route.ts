import { limitCommunitySearch, searchCommunity } from "@/server/community-search";
import { communityRoute } from "@/server/community-route";
export const runtime = "nodejs";
// Phones: the community search sheet. A member-scoped read over products, channels, forum, events and members; 60 requests a minute per person.
export const GET = communityRoute<{ slug: string }>(async ({ db, user, params, request }) =>
  await limitCommunitySearch(db, user) ?? searchCommunity(db, user, params.slug, new URL(request.url).searchParams.get("q") ?? ""), { write: false });
