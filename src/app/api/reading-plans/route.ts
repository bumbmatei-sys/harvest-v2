import { bibleResponse } from "@/server/bible-http";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { listPublishedReadingPlans } from "@/server/reading-plans";

/** Approved reading plans, readable without signing in. */
export function GET(request: Request) {
  return bibleScreensEnabled() ? bibleResponse(request, (db, params) => listPublishedReadingPlans(db, params.page)) : new Response(null, { status: 404 });
}
