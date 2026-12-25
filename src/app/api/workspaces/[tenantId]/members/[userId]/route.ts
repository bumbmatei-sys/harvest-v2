import { z } from "zod";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { removeMember } from "@/server/access";
import { releaseOfficeNow } from "@/server/office-gate";

type Context = { params: Promise<{ tenantId: string; userId: string }> };

// Removes one member. The database function enforces who may (owner/admin, never an owner, admin targets need owner or the admin-management right) and audits it.
export async function DELETE(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const actor = await verifiedUser(request);
    const { tenantId, userId } = await context.params;
    const removed = await removeMember(getDb(), actor, z.uuid().parse(tenantId), userId);
    await releaseOfficeNow(getDb());
    return Response.json(removed, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
