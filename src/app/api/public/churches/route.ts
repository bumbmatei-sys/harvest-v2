import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled, searchChurchDirectory } from "@/server/church-directory";
import { errorResponse } from "@/server/http";
import { churchScope, throttlePublicRead } from "@/server/public-read-limit";

export async function GET(request: Request) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const limited = await throttlePublicRead(request, churchScope(new URL(request.url).searchParams));
    if (limited) return limited;
    const query = new URL(request.url).searchParams;
    return Response.json(await searchChurchDirectory(getDb(), {
      name: query.get("name"), cityRegion: query.get("cityRegion"), after: query.get("after"),
    }), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
