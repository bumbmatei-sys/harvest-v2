import { z } from "zod";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { socialRouteDeps } from "@/server/social-publish-gate";
import { connectionUse, disconnectConnection, refreshConnectionHealth, setConnectionEnabled } from "@/server/social/service";
export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; connectionId: string }> };
const noStore = { "Cache-Control": "private, no-store" };
const patch = z.union([z.object({ enabled: z.boolean() }).strict(), z.object({ refreshHealth: z.literal(true) }).strict()]);
/** Owner/admin: enable, disable, or re-check one linked account. */
export async function PATCH(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, connectionId } = await context.params, body = patch.parse(await request.json());
    return Response.json("enabled" in body ? await setConnectionEnabled(getDb(), user, tenantId, connectionId, body.enabled, socialRouteDeps()) : await refreshConnectionHealth(getDb(), user, tenantId, connectionId, socialRouteDeps()), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
/** Owner/admin: how many waiting posts name the account, asked before removing it. */
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { tenantId, connectionId } = await context.params;
    return Response.json(await connectionUse(getDb(), user, tenantId, connectionId, socialRouteDeps()), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
/** Owner/admin: removes the account. */
export async function DELETE(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, connectionId } = await context.params;
    return Response.json(await disconnectConnection(getDb(), user, tenantId, connectionId, socialRouteDeps()), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
