import { z } from "zod";
import { message } from "@/i18n/messages";
import { referralBody, referralResponse } from "@/server/church-referral-http";
import { quoteReferral, referralSubjectRights, sendReferral } from "@/server/church-referrals";
import { AccessError } from "@/server/permissions";

const command = z.object({ action: z.enum(["quote", "submit", "access", "withdraw"]), input: z.unknown() }).strict();

export function POST(request: Request) {
  return referralResponse(request, "optional", async (db, user) => {
    const { action, input } = command.parse(await referralBody(request));
    if (action === "access") return referralSubjectRights(db, user, input, false);
    if (action === "withdraw") {
      try { await referralSubjectRights(db, user, input, true); }
      catch (error) {
        if (!(error instanceof AccessError) || error.status !== 404) throw error;
      }
      return { acknowledged: true };
    }
    if (!user) throw new AccessError(401, message("Errors.signInToContinue"));
    return action === "quote" ? quoteReferral(db, user, input) : sendReferral(db, user, input);
  });
}
