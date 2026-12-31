import { throttleConfiguredRead } from "@/server/configured-read-limit";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { landingSample } from "@/server/catalog-landing";
import { getFileStorage } from "@/server/storage";

export const runtime = "nodejs";
/** One "Look inside" picture of a public product (1 to 3): a short redirect to a one-minute signed address. Anything else answers the same 404. */
export async function GET(request: Request, context: { params: Promise<{ slug: string; page: string }> }) {
  const gone = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!freeCatalogEnabled()) return gone();
  const { slug, page } = await context.params;
  if (!/^[1-3]$/.test(page)) return gone();
  const limited = await throttleConfiguredRead(request, "picture");
  if (limited) return limited;
  try {
    const file = (await landingSample(getDb(), slug))[Number(page) - 1];
    if (!file) return gone();
    const url = await getFileStorage(null).presignDownload(file.key, file.name, { inlineImage: file.mime });
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
  } catch { return gone(); }
}
