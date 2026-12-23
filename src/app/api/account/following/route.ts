import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { followByHandle, followedMinistries } from "@/server/follows";
import { readPersonalJson } from "@/server/request-json";

const headers = { "Cache-Control": "private, no-store" };
const closed = () => churchDirectoryListingEnabled() ? null : new Response(null, { status: 404 });

export async function GET(request: Request) {
  try { return closed() ?? Response.json({ items: await followedMinistries(getDb(), await verifiedUser(request)) }, { headers }); }
  catch (error) { return errorResponse(error); }
}
export async function POST(request: Request) {
  try {
    const off = closed();
    if (off) return off;
    verifyOrigin(request);
    return Response.json(await followByHandle(getDb(), await verifiedUser(request), await readPersonalJson(request)), { headers });
  } catch (error) { return errorResponse(error); }
}
