import { getDb } from "@/db/client";
import { publicEventCoverResponse } from "@/server/public-event-cover";
import { getFileStorage } from "@/server/storage";

export const runtime = "nodejs";
/** A public event's picture, from our own address. */
export async function GET(_request: Request, context: { params: Promise<{ handle: string; slug: string }> }) {
  const { handle, slug } = await context.params;
  return publicEventCoverResponse(getDb(), handle, slug, () => getFileStorage(null));
}
