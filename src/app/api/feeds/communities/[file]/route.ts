import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { communityCalendarFeedResponse } from "@/server/community-calendar-feed";
import { eventsEnabled } from "@/server/events-mode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  return communityCalendarFeedResponse(getDb(), (await context.params).file, communitiesEnabled() && eventsEnabled());
}
