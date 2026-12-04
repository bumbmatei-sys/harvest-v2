import { getDb } from "@/db/client";
import { listInactiveContacts } from "@/server/crm-inactivity";
import { errorResponse, verifiedUser } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };

// People flagged for the 24-month inactivity review (owners and admins). Read-only; `?page=` pages by 50.
export async function GET(request: Request, { params }: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await params;
    return Response.json(await listInactiveContacts(getDb(), user, tenantId, new URL(request.url).searchParams.get("page")),
      { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
