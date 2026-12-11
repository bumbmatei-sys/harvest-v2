import { z } from "zod";
import { referralBody, referralResponse } from "@/server/church-referral-http";
import { referralNotices } from "@/server/church-referrals";

type Context = { params: Promise<{ tenantId: string }> };
const mark = z.object({ id: z.uuid() }).strict();

export function GET(request: Request, { params }: Context) {
  return referralResponse(request, "user", async (db, user) =>
    ({ items: await referralNotices(db, user!, (await params).tenantId) }));
}

export function PATCH(request: Request, { params }: Context) {
  return referralResponse(request, "user", async (db, user) =>
    referralNotices(db, user!, (await params).tenantId, mark.parse(await referralBody(request)).id));
}
