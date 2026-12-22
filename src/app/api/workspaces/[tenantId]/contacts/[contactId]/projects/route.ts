import { getDb } from "@/db/client";
import { listPersonProjects, personProjectCandidates } from "@/server/campaign-links";
import { errorResponse, verifiedUser } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; contactId: string }> };
const headers = { "Cache-Control": "private, no-store" };

// The projects a person is linked to; with ?candidates, the ones they could still be added to. Changes go through the project's links route.
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId, contactId } = await context.params, query = new URL(request.url).searchParams;
    const data = query.has("candidates") ? { rows: await personProjectCandidates(getDb(), user, tenantId, contactId, query.get("q") ?? "") }
      : await listPersonProjects(getDb(), user, tenantId, contactId);
    return Response.json(data, { headers });
  } catch (error) { return errorResponse(error); }
}
