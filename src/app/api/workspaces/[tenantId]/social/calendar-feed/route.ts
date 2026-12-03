import { createSocialCalendarFeed, revokeSocialCalendarFeed, socialCalendarFeedState } from "@/server/social/calendar-feed";
import { publishResponse } from "@/server/social/publish-http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };

/** Whether you have a calendar subscription link in this ministry. */
export function GET(request: Request, context: Context) {
  return publishResponse(request, context, false, (db, user, { tenantId }, deps) => socialCalendarFeedState(db, user, tenantId, deps));
}
/** Creates your link, or replaces it (the old address stops working). The address is in this answer only. */
export function POST(request: Request, context: Context) {
  return publishResponse(request, context, true, (db, user, { tenantId }, deps) => createSocialCalendarFeed(db, user, tenantId, deps));
}
/** Removes your link. */
export function DELETE(request: Request, context: Context) {
  return publishResponse(request, context, true, (db, user, { tenantId }, deps) => revokeSocialCalendarFeed(db, user, tenantId, deps));
}
