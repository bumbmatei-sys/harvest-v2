import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { feedKinds, followedActivity, markActivityRead } from "@/server/followed-feed";

const headers = { "Cache-Control": "private, no-store" };
const closed = () => freeCatalogEnabled() ? null : new Response(null, { status: 404 });

export async function GET(request: Request) {
  try {
    const off = closed();
    if (off) return off;
    const user = await verifiedUser(request);
    const asked = new URL(request.url).searchParams.get("kind");
    return Response.json(await followedActivity(getDb(), user, feedKinds.find((kind) => kind === asked) ?? "all"), { headers });
  } catch (error) { return errorResponse(error); }
}
/** Mark all read. */
export async function POST(request: Request) {
  try {
    const off = closed();
    if (off) return off;
    verifyOrigin(request);
    return Response.json(await markActivityRead(getDb(), await verifiedUser(request)), { headers });
  } catch (error) { return errorResponse(error); }
}
