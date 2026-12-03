import { communityRoute } from "@/server/community-route";
import { communityWelcome } from "@/server/community-welcome";

type Params = { slug: string };

// HC-12: the new member's welcome journey (welcome card, rules, starter course, next events). Members only; 404 otherwise.
export const GET = communityRoute<Params>(async ({ db, user, params }) =>
  (await communityWelcome(db, user, params.slug)) ?? new Response(null, { status: 404 }), { write: false });
