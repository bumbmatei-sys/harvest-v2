import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { getHomeLayout, resetHomeLayout, saveHomeLayout } from "@/server/home-layout";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { AccessError } from "@/server/permissions";
import { readBoundedJson } from "@/server/request-json";

/** The signed-in person's own phone Home in this ministry (Harvest Mobile M19): read, save, reset. Same-origin writes, never cached. */
export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, { params }: Context) {
  try {
    const user = await verifiedUser(request), { tenantId } = await params;
    return Response.json(await getHomeLayout(getDb(), user, tenantId), { headers });
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await params;
    const input = await readBoundedJson(request, 2048, () => new AccessError(413, message("Errors.checkTheSuppliedDetails")));
    return Response.json(await saveHomeLayout(getDb(), user, tenantId, input), { headers });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await params;
    return Response.json(await resetHomeLayout(getDb(), user, tenantId), { headers });
  } catch (error) { return errorResponse(error); }
}
