import { getDb } from "@/db/client";
import { listContent } from "@/server/content-list";
import { errorResponse, verifiedSessionUser } from "@/server/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try {
    const user = await verifiedSessionUser(request), { tenantId } = await context.params;
    const search = new URL(request.url).searchParams;
    return Response.json(await listContent(getDb(), user.id, tenantId, Object.fromEntries(search)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
