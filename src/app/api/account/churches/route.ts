import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { listChurches, setChurchFollow } from "@/server/personal-churches";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { readPersonalJson } from "@/server/request-json";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request);
    const query = new URL(request.url).searchParams;
    return Response.json(await listChurches(getDb(), user, { name: query.get("name"), cityRegion: query.get("cityRegion") }), { headers });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await setChurchFollow(getDb(), user, await readPersonalJson(request)), { headers });
  } catch (error) { return errorResponse(error); }
}
