import { getDb } from "@/db/client";
import { publicEventCoverResponse } from "@/server/public-event-cover";
import { throttlePublicRead } from "@/server/public-read-limit";
import { getFileStorage } from "@/server/storage";

export const runtime = "nodejs";
/** A public event's picture, from our own address. */
export async function GET(request: Request, context: { params: Promise<{ handle: string; slug: string }> }) {
  const limited = await throttlePublicRead(request, "event-cover");
  if (limited) return limited;
  const { handle, slug } = await context.params;
  return publicEventCoverResponse(getDb(), handle, slug, () => getFileStorage(null));
}
