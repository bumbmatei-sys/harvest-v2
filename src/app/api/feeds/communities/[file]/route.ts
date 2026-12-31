import { throttleFeedRead } from "@/server/configured-read-limit";
import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { communityCalendarFeedResponse } from "@/server/community-calendar-feed";
import { eventsEnabled } from "@/server/events-mode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request, context: { params: Promise<{ file: string }> }) {
  const db = communitiesEnabled() && eventsEnabled() ? getDb() : null;
  const { file } = await context.params;
  const answer = () => communityCalendarFeedResponse(db, file);
  // With the feature off there is nothing to count.
  return db ? throttleFeedRead(request, file, answer) : answer();
}
