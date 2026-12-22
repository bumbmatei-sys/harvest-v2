import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled, churchMapMarks } from "@/server/church-directory";
import { errorResponse } from "@/server/http";
import { throttlePublicRead } from "@/server/public-read-limit";

/** A read sent as POST: the area a visitor looks at is often where they are, so it stays out of addresses and access logs. */
export async function POST(request: Request) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const limited = await throttlePublicRead(request, "church-directory");
    if (limited) return limited;
    return Response.json(await churchMapMarks(getDb(), await request.json()), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
