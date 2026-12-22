import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled, nearbyChurches } from "@/server/church-directory";
import { errorResponse } from "@/server/http";
import { throttlePublicRead } from "@/server/public-read-limit";

/** A read sent as POST, so the visitor's position is never part of an address, a referrer or an access log. */
export async function POST(request: Request) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const limited = await throttlePublicRead(request, "church-directory");
    if (limited) return limited;
    return Response.json(await nearbyChurches(getDb(), await request.json()), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
