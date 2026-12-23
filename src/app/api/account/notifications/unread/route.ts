import { getDb } from "@/db/client";
import { eventFeed } from "@/server/event-notices";
import { errorResponse, verifiedUser } from "@/server/http";
import { personalNoticeSummary } from "@/server/personal-notices";
import { communitiesEnabled } from "@/server/communities-mode";

/** How many notices the signed-in person has unread across their joined communities (the personal header's bell dot), asked after hydration. Never cached. */
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!communitiesEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request);
    const [summary, events] = await Promise.all([personalNoticeSummary(getDb(), user, 0), eventFeed(getDb(), user)]);
    return Response.json({ unread: summary.unread + events.filter((item) => item.unread).length }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
