import { getDb } from "@/db/client";
import { publicBioPdfFile } from "@/server/link-in-bio";
import { throttlePublicRead } from "@/server/public-read-limit";
import { openPrivateFile } from "@/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

/** The bytes of one public PDF of a published page, for Harvest's reader on that page: inline, never cached, never an attachment. */
export async function GET(request: Request, context: { params: Promise<{ handle: string; file: string }> }) {
  const limited = await throttlePublicRead(request, "public-file");
  if (limited) return limited;
  const { handle, file: id } = await context.params;
  const file = await publicBioPdfFile(getDb(), handle, id);
  const body = file ? await openPrivateFile(file.key) : null;
  if (!file || !body) return missing();
  return new Response(body, { headers: { "Content-Type": "application/pdf", "Content-Length": String(file.size), "Content-Disposition": "inline",
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" } });
}
