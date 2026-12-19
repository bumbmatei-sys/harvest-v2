import { z } from "zod";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { removeMember } from "@/server/access";

type Context = { params: Promise<{ tenantId: string; userId: string }> };

// Removes one member. The database function enforces who may (owner/admin, never an owner, admin targets need owner or the admin-management right) and audits it.
export async function DELETE(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const actor = await verifiedUser(request);
    const { tenantId, userId } = await context.params;
    return Response.json(await removeMember(getDb(), actor, z.uuid().parse(tenantId), userId), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
