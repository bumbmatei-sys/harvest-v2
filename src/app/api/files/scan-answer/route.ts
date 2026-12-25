import { getDb } from "../../../../db/client";
import { appQuery, applyAnswer, fileScanOn, verifiedAnswer } from "../../../../server/files/scan-gate";
import { errorResponse } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

/** The scanner's answer. No session: the signature over the exact body is the whole proof. Off with the switch. */
export async function POST(request: Request) {
  try {
    if (!fileScanOn()) return new Response(null, { status: 404, headers });
    if (Number(request.headers.get("content-length") ?? 0) > 2_048) return new Response(null, { status: 413, headers });
    const body = await request.text();
    const given = body.length <= 2_048 ? verifiedAnswer(body, request.headers.get("x-scan-signature") ?? "") : null;
    if (!given) return new Response(null, { status: 401, headers });
    await applyAnswer(appQuery(getDb()), given);
    return new Response(null, { status: 204, headers });
  } catch (error) {
    return errorResponse(error);
  }
}
