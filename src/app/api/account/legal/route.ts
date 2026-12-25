import { z } from "zod";
import { legalIds } from "@/content/legal/documents";
import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { AccessError } from "@/server/permissions";
import { readPersonalJson } from "@/server/request-json";
import { legalPagesEnabled } from "@/lib/legal-mode";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { agreeToLegal } from "@/server/legal";

export const runtime = "nodejs";

const agreement = z.object({ texts: z.array(z.object({ id: z.enum(legalIds), version: z.string().min(1).max(20) }).strict()).min(1).max(legalIds.length) }).strict();

/** "I agree" to the versions the person was shown, for the signed-in person only; any other version is refused (409). Off with the legal pages switch. */
export async function POST(request: Request) {
  if (!legalPagesEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    const body = agreement.safeParse(await readPersonalJson(request));
    if (!body.success) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
    if (!await agreeToLegal(getDb(), user, body.data.texts)) throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
    return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
