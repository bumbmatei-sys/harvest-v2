import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { communityCalendarFeedResponse } from "@/server/community-calendar-feed";
import { eventsEnabled } from "@/server/events-mode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  const db = communitiesEnabled() && eventsEnabled() ? getDb() : null;
  return communityCalendarFeedResponse(db, (await context.params).file);
}
