import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { communitiesEnabled } from "@/server/communities-mode";
import { listSavedPosts, setSavedPost } from "@/server/saved-posts";
import { readPersonalJson } from "@/server/request-json";

const headers = { "Cache-Control": "private, no-store" };
const closed = () => communitiesEnabled() ? null : new Response(null, { status: 404 });

export async function GET(request: Request) {
  try { return closed() ?? Response.json(await listSavedPosts(getDb(), await verifiedUser(request), Number(new URL(request.url).searchParams.get("offset") ?? 0)), { headers }); }
  catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request) {
  try {
    const off = closed();
    if (off) return off;
    verifyOrigin(request);
    return Response.json(await setSavedPost(getDb(), await verifiedUser(request), await readPersonalJson(request)), { headers });
  } catch (error) { return errorResponse(error); }
}
