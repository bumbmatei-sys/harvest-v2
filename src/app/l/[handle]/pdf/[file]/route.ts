import { getDb } from "@/db/client";
import { bioPath } from "@/lib/link-in-bio";
import { validBioPdfGrant } from "@/server/bio-pdf-grant";
import { publicBioPdfFile } from "@/server/link-in-bio";
import { throttlePublicRead } from "@/server/public-read-limit";
import { openPrivateFile } from "@/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };

/**
 * The bytes of one public PDF, for the reader on its page: only with that page's short grant, and only to a script of the same site. Anyone who
 * opens the bare address is shown the page's reader list, never the file.
 */
export async function GET(request: Request, context: { params: Promise<{ handle: string; file: string }> }) {
  const limited = await throttlePublicRead(request, "public-file");
  if (limited) return limited;
  const { handle, file: id } = await context.params;
  const grant = new URL(request.url).searchParams.get("grant");
  if (!validBioPdfGrant(handle, id, grant) || request.headers.get("sec-fetch-dest") !== "empty" || request.headers.get("sec-fetch-site") !== "same-origin") {
    return new Response(null, { status: 302, headers: { ...headers, Location: `${bioPath(handle)}/pdfs` } });
  }
  const file = await publicBioPdfFile(getDb(), handle, id);
  const body = file ? await openPrivateFile(file.key) : null;
  if (!file || !body) return new Response(null, { status: 404, headers });
  return new Response(body, { headers: { ...headers, "Content-Type": "application/pdf", "Content-Length": String(file.size), "Content-Disposition": "inline" } });
}
