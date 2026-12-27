import { getDb } from "@/db/client";
import { correctionMinistries, sendCorrectionRequest } from "@/server/correction-requests";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { readPersonalJson } from "@/server/request-json";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

/** The ministries the signed-in person can ask to correct something. */
export async function GET(request: Request) {
  try {
    return Response.json(await correctionMinistries(getDb(), await verifiedUser(request)), { headers });
  } catch (error) { return errorResponse(error); }
}

/** { tenantId, wrong, shouldBe, key }: one correction request to one of them. */
export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await sendCorrectionRequest(getDb(), user, await readPersonalJson(request)), { headers });
  } catch (error) { return errorResponse(error); }
}
