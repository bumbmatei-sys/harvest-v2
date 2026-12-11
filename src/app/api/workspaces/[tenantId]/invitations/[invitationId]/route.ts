import { createHash } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { reissueInvitationLink, revokeInvitation } from "@/server/access";
import { chargeRateLimit, rateLimitResponse } from "@/server/request-rate-limit";

type Context = { params: Promise<{ tenantId: string; invitationId: string }> };
const reissueInput = z.strictObject({ action: z.literal("reissue_link") });
let reissueCharges = 0;

export async function POST(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request);
    const { tenantId, invitationId } = await context.params;
    const workspace = z.uuid().parse(tenantId);
    const id = z.uuid().parse(invitationId);
    reissueInput.parse(await request.json());
    const db = getDb();
    const key = createHash("sha256").update(userId).digest("hex");
    const charge = await chargeRateLimit(db, "workspace-invitation-reissue:", key, 6, 60_000, Date.now(), ++reissueCharges % 50 === 0);
    if (charge.limited) return rateLimitResponse(charge.retryAfter);
    return Response.json(await reissueInvitationLink(db, userId, workspace, id), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request);
    const { tenantId, invitationId } = await context.params;
    return Response.json(await revokeInvitation(getDb(), userId, z.uuid().parse(tenantId), invitationId));
  } catch (error) { return errorResponse(error); }
}
