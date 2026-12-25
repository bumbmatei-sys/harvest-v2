import { z } from "zod";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { changeMemberAccess, listMemberAccess } from "@/server/access";
import { releaseOfficeNow } from "@/server/office-gate";
export async function GET(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try { const userId = await verifiedUser(request); return Response.json(await listMemberAccess(getDb(), userId, z.uuid().parse((await context.params).tenantId))); } catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request);
    const changed = await changeMemberAccess(getDb(), userId, z.uuid().parse((await context.params).tenantId), await request.json());
    // Someone who is no longer owner or admin loses the Office right with it.
    await releaseOfficeNow(getDb());
    return Response.json(changed);
  } catch (error) { return errorResponse(error); }
}
