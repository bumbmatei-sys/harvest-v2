import { getDb } from "@/db/client";
import { zonedIsoDate } from "@/lib/time-zone";
import { requestZone } from "@/server/request-zone";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { getMinisterProfile, ministerDirectoryEnabled, removeMinisterProfile, saveMinisterProfile } from "@/server/minister-profile";
import { readPersonalJson } from "@/server/request-json";

const closed = () => ministerDirectoryEnabled() ? null : new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
const answer = (body: unknown) => Response.json(body, { headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: Request) {
  try { return closed() ?? answer(await getMinisterProfile(getDb(), await verifiedUser(request))); } catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request) {
  try {
    const off = closed();
    if (off) return off;
    verifyOrigin(request);
    const user = await verifiedUser(request);
    // "Today" is the day the person's form offered: their own zone's, not the server's.
    const db = getDb(), body = await readPersonalJson(request);
    return answer(await saveMinisterProfile(db, user, body, zonedIsoDate(new Date(), await requestZone(db, user, request))));
  } catch (error) { return errorResponse(error); }
}
export async function DELETE(request: Request) {
  try {
    const off = closed();
    if (off) return off;
    verifyOrigin(request);
    return answer(await removeMinisterProfile(getDb(), await verifiedUser(request)));
  } catch (error) { return errorResponse(error); }
}
