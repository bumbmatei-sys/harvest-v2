import { referralBody, referralResponse } from "@/server/church-referral-http";
import { referralLiaisons } from "@/server/church-referrals";

type Context = { params: Promise<{ tenantId: string }> };

export function GET(request: Request, { params }: Context) {
  return referralResponse(request, "user", async (db, user) => referralLiaisons(db, user!, (await params).tenantId));
}

export function PUT(request: Request, { params }: Context) {
  return referralResponse(request, "user", async (db, user) => referralLiaisons(db, user!, (await params).tenantId, await referralBody(request)));
}
