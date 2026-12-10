import { referralBody, referralResponse } from "@/server/church-referral-http";
import { reviewChurchReferrals } from "@/server/church-referrals";

export function GET(request: Request) {
  return referralResponse(request, "staff", async (db, user) =>
    reviewChurchReferrals(db, user!, { action: "queue", after: new URL(request.url).searchParams.get("after") }));
}

export function PATCH(request: Request) {
  return referralResponse(request, "staff", async (db, user) => reviewChurchReferrals(db, user!, await referralBody(request)));
}
