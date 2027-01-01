import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled, nearbyChurches } from "@/server/church-directory";
import { errorResponse } from "@/server/http";
import { AccessError } from "@/server/permissions";
import { churchScope, throttlePublicRead } from "@/server/public-read-limit";
import { readBoundedJson } from "@/server/request-json";
import { message } from "@/i18n/messages";

/** A read sent as POST, so the visitor's position is never part of an address, a referrer or an access log. */
/** A question is a point or an area and a short name: far under this. */
const maxBytes = 2048;

export async function POST(request: Request) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    // The small body is read first, as it says whether this is a search. One that cannot be read still counts.
    let question: unknown, unread: unknown;
    try { question = await readBoundedJson(request, maxBytes, () => new AccessError(413, message("Errors.checkTheSuppliedDetails"))); } catch (error) { unread = error; }
    const limited = await throttlePublicRead(request, churchScope(question));
    if (limited) return limited;
    if (unread) throw unread;
    return Response.json(await nearbyChurches(getDb(), question), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
