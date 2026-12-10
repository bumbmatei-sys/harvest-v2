import { z } from "zod";
import { referralBody, referralResponse } from "@/server/church-referral-http";
import { inviteToReferral, listReferrals, referralDestinations } from "@/server/church-referrals";

type Context = { params: Promise<{ tenantId: string }> };
const view = z.enum(["destinations", "inbox", "outbox"]);

export function GET(request: Request, { params }: Context) {
  return referralResponse(request, "user", async (db, user) => {
    const { tenantId } = await params;
    const search = new URL(request.url).searchParams;
    const page = view.parse(search.get("view"));
    if (page === "destinations") return referralDestinations(db, user!, tenantId, search.get("after"));
    const before = search.get("before");
    const id = search.get("id");
    return listReferrals(db, user!, tenantId, page, before || id ? { before, id } : undefined);
  });
}

export function POST(request: Request, { params }: Context) {
  return referralResponse(request, "user", async (db, user) =>
    inviteToReferral(db, user!, (await params).tenantId, await referralBody(request)));
}
