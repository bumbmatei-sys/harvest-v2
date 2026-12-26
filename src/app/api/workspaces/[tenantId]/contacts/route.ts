import { getDb } from "@/db/client";
import { createContact, listContacts } from "@/server/contacts";
import { errorResponse, searchParamsRecord, verifiedUser, verifyOrigin } from "@/server/http";
export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json(await listContacts(getDb(), user, tenantId, searchParamsRecord(request.url)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await context.params;
    return Response.json(await createContact(getDb(), user, tenantId, await request.json(), request.headers.get("Idempotency-Key")), { status: 201 });
  } catch (error) { return errorResponse(error); }
}
