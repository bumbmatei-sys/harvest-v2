import { throttleConfiguredRead } from "@/server/configured-read-limit";
import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { publicCommunityPicture } from "@/server/community-pictures-public";
import { getFileStorage } from "@/server/storage";

export const runtime = "nodejs";
const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
/**
 * A community's public picture (public page and Discover cards): a short redirect to a one-minute signed address. Unknown, private (hidden), not
 * published, paused, without a picture and unavailable all answer the same 404; the storage key never reaches the visitor.
 */
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  if (!communitiesEnabled()) return missing();
  const limited = await throttleConfiguredRead(request, "picture");
  if (limited) return limited;
  const { slug } = await context.params;
  try {
    const file = await publicCommunityPicture(getDb(), slug);
    if (!file) return missing();
    const url = await getFileStorage(null).presignDownload(file.key, file.name, { inlineImage: file.mime });
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
  } catch { return missing(); }
}
