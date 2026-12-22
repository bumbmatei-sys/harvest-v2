import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled, churchMapMarks } from "@/server/church-directory";
import { errorResponse } from "@/server/http";
import { AccessError } from "@/server/permissions";
import { throttlePublicRead } from "@/server/public-read-limit";
import { readBoundedJson } from "@/server/request-json";
import { message } from "@/i18n/messages";

/** A read sent as POST: the area a visitor looks at is often where they are, so it stays out of addresses and access logs. */
/** A question is a point or an area and a short name: far under this. */
const maxBytes = 2048;

export async function POST(request: Request) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const limited = await throttlePublicRead(request, "church-map");
    if (limited) return limited;
    return Response.json(await churchMapMarks(getDb(), await readBoundedJson(request, maxBytes, () => new AccessError(413, message("Errors.checkTheSuppliedDetails")))), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
