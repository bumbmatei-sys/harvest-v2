import { referralBody, referralResponse } from "@/server/church-referral-http";
import { decideReferral, readReferral } from "@/server/church-referrals";

type Context = { params: Promise<{ tenantId: string; referralId: string }> };

export function GET(request: Request, { params }: Context) {
  return referralResponse(request, "user", async (db, user) => {
    const { tenantId, referralId } = await params;
    return readReferral(db, user!, tenantId, referralId);
  });
}

export function PATCH(request: Request, { params }: Context) {
  return referralResponse(request, "user", async (db, user) => {
    const { tenantId, referralId } = await params;
    return decideReferral(db, user!, tenantId, referralId, await referralBody(request));
  });
}
