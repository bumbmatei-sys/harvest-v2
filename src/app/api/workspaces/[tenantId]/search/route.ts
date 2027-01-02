import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { searchWorkspaceRecordsWithStatus } from "@/server/phone-search";
export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };
/** The phone's global search: records this person can already read, one list per kind (see `searchWorkspaceRecordsWithStatus`). */
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await context.params;
    const q = new URL(request.url).searchParams.get("q") ?? "";
    return Response.json(await searchWorkspaceRecordsWithStatus(getDb(), user, tenantId, q), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
