import { getDb } from "@/db/client";
import { eventProjectCandidates, listEventProjects, listRecordProjects, recordProjectCandidates } from "@/server/campaign-links";
import { errorResponse, verifiedUser } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; kind: string; targetId: string }> };
const headers = { "Cache-Control": "private, no-store" };

// The projects a record is linked to; with ?candidates, the ones it could still be added to. Changes go through the project's links route.
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId, kind, targetId } = await context.params, query = new URL(request.url).searchParams;
    const q = query.get("q") ?? "";
    // An event's links are kept by Events, not with the other linked records.
    const data = query.has("candidates") ? { rows: kind === "event" ? await eventProjectCandidates(getDb(), user, tenantId, targetId, q) : await recordProjectCandidates(getDb(), user, tenantId, kind, targetId, q) }
      : kind === "event" ? await listEventProjects(getDb(), user, tenantId, targetId) : await listRecordProjects(getDb(), user, tenantId, kind, targetId);
    return Response.json(data, { headers });
  } catch (error) { return errorResponse(error); }
}
