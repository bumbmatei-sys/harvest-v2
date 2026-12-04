import { getDb } from "@/db/client";
import { socialRouteDeps } from "@/server/social-publish-gate";
import { socialCalendarFeedResponse } from "@/server/social/calendar-feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ file: string }> };

/** A person's private calendar subscription of scheduled social posts. The secret in the address is the only credential; no session is read. */
export async function GET(_request: Request, context: Context) {
  return socialCalendarFeedResponse(getDb(), (await context.params).file, socialRouteDeps());
}
