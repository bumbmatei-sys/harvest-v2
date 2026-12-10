import { getDb } from "@/db/client";
import { listMinistryConnectLinks } from "@/server/connect-ministry";
import { errorResponse, verifiedUser } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };

// Every QR code and link in the ministry (campaigns:read, the same as the per-campaign links read).
// limit: integer >= 1 (default 50, clamped to 200); cursor: the previous page's nextCursor; status: draft|published|disabled|archived; q: search text.
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await context.params;
    const query = new URL(request.url).searchParams, limit = query.get("limit");
    if (limit !== null && !/^\d{1,9}$/.test(limit)) throw new SyntaxError();
    return Response.json(await listMinistryConnectLinks(getDb(), user, tenantId, { limit: limit === null ? undefined : Number(limit),
      cursor: query.get("cursor") ?? undefined, status: (query.get("status") ?? undefined) as never, q: query.get("q") ?? undefined }),
    { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
