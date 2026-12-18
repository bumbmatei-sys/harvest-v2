import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { verifiedUser } from "@/server/http";
import { memberCommunityCover } from "@/server/community-cover";
import { getFileStorage } from "@/server/storage";

export const runtime = "nodejs";
const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
/**
 * The community's hero cover for its members (phones): a short redirect to a one-minute signed address. Anyone who cannot read the community,
 * a community without a cover and any failure answer the same 404; the storage key never reaches the browser.
 */
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  if (!communitiesEnabled()) return missing();
  try {
    const user = await verifiedUser(request), { slug } = await context.params;
    const file = await memberCommunityCover(getDb(), user, slug);
    if (!file) return missing();
    const url = await getFileStorage(null).presignDownload(file.key, file.name, { inlineImage: file.mime });
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=45", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
  } catch { return missing(); }
}
