import { getDb } from "@/db/client";
import { bibleResponse } from "@/server/bible-http";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { listPublishedReadingPlans } from "@/server/reading-plans";

/** Approved reading plans, readable without signing in. */
export function GET(request: Request) {
  return bibleScreensEnabled() ? bibleResponse(request, async () => ({ plans: await listPublishedReadingPlans(getDb()) })) : new Response(null, { status: 404 });
}
