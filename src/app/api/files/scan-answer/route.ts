import { getDb } from "../../../../db/client";
import { appQuery, applyAnswer, fileScanOn, verifiedAnswer } from "../../../../server/files/scan-gate";
import { errorResponse } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

/** The body as text, read no further than 2 KB whatever its length header says, or null when it is longer. */
async function boundedText(request: Request) {
  const reader = request.body?.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2_048) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** The scanner's answer. No session: the signature over the exact body is the whole proof. Off with the switch. */
export async function POST(request: Request) {
  try {
    if (!fileScanOn()) return new Response(null, { status: 404, headers });
    const body = await boundedText(request);
    if (body === null) return new Response(null, { status: 413, headers });
    const given = verifiedAnswer(body, request.headers.get("x-scan-signature") ?? "");
    if (!given) return new Response(null, { status: 401, headers });
    await applyAnswer(appQuery(getDb()), given);
    return new Response(null, { status: 204, headers });
  } catch (error) {
    return errorResponse(error);
  }
}
