import { getDb } from "@/db/client";
import { bioPdfGrant } from "@/server/bio-pdf-grant";
import { publicBioPdfFile } from "@/server/link-in-bio";
import { throttlePublicRead } from "@/server/public-read-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };

/** A grant of a few minutes for the reader on the page itself: a script of the same site may ask, a visit or another site may not. */
export async function GET(request: Request, context: { params: Promise<{ handle: string; file: string }> }) {
  const limited = await throttlePublicRead(request, "public-file");
  if (limited) return limited;
  const { handle, file } = await context.params;
  if (request.headers.get("sec-fetch-site") !== "same-origin" || request.headers.get("sec-fetch-dest") !== "empty" || !await publicBioPdfFile(getDb(), handle, file)) {
    return new Response(null, { status: 404, headers });
  }
  return Response.json({ grant: bioPdfGrant(handle, file) }, { headers });
}
