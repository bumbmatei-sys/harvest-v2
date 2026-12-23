import { getDb } from "@/db/client";
import { listRecordProjects, recordProjectCandidates } from "@/server/campaign-links";
import { errorResponse, verifiedUser } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; kind: string; targetId: string }> };
const headers = { "Cache-Control": "private, no-store" };

// The projects a record is linked to; with ?candidates, the ones it could still be added to. Changes go through the project's links route.
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId, kind, targetId } = await context.params, query = new URL(request.url).searchParams;
    const data = query.has("candidates") ? { rows: await recordProjectCandidates(getDb(), user, tenantId, kind, targetId, query.get("q") ?? "") }
      : await listRecordProjects(getDb(), user, tenantId, kind, targetId);
    return Response.json(data, { headers });
  } catch (error) { return errorResponse(error); }
}
