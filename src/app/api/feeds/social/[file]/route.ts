import { isCalendarFeedFile, throttleConfiguredRead } from "@/server/configured-read-limit";
import { getDb } from "@/db/client";
import { socialRouteDeps } from "@/server/social-publish-gate";
import { socialCalendarFeedResponse } from "@/server/social/calendar-feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ file: string }> };

/** A person's private calendar subscription of scheduled social posts. The secret in the address is the only credential; no session is read. */
export async function GET(request: Request, context: Context) {
  const { file } = await context.params;
  // Only a link that could exist is counted: any other name is refused below without a read.
  const limited = isCalendarFeedFile(file) ? await throttleConfiguredRead(request, "calendar-feed", file) : null;
  return limited ?? socialCalendarFeedResponse(getDb(), file, socialRouteDeps());
}
