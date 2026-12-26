import { getDb, type Database } from "../db/client";
import { message } from "../i18n/messages";
import { getAuth } from "./auth-instance";
import { requireReferrals } from "./church-referrals";
import { pgCode } from "./contacts";
import { errorResponse, verifyOrigin } from "./http";
import { AccessError } from "./permissions";
import { readBoundedJson } from "./request-json";
import { requireStaff } from "./platform/require-staff";

type Identity = "user" | "optional" | "staff";

export async function referralResponse<T>(
  request: Request,
  identity: Identity,
  action: (db: Database, user: string | null) => Promise<T>,
) {
  let response: Response;
  try {
    requireReferrals();
    if (request.method !== "GET") verifyOrigin(request);
    const session = await getAuth().api.getSession({ headers: request.headers });
    if (!session && identity !== "optional") throw new AccessError(401, message("Errors.signInToContinue"));
    const db = getDb();
    const work = () => action(db, session?.user.id ?? null);
    response = Response.json(identity === "staff" ? await (await requireStaff(request, "answer", { originChecked: true })).run(work) : await work());
  } catch (error) {
    if (pgCode(error) === "P0429") {
      const now = new Date();
      const nextDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      const retryAfter = Math.max(1, Math.ceil((nextDay - now.getTime()) / 1000));
      response = Response.json({ error: message("Intake.limited") }, {
        status: 429, headers: { "Retry-After": String(retryAfter) },
      });
    } else {
      response = errorResponse(error);
    }
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export function referralBody(request: Request) {
  return readBoundedJson(request, 8_192, () => new AccessError(400, message("Errors.checkTheSuppliedDetails")));
}
