import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { verifiedUser } from "@/server/http";
import { memberCommunityCover } from "@/server/community-cover";
import { publicCommunityCover } from "@/server/community-pictures-public";
import { getFileStorage } from "@/server/storage";

export const runtime = "nodejs";
const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
/**
 * The community's cover: a short redirect to a one-minute signed address. A community with a public page shows it to anyone (the page's own rule:
 * published, not hidden, not paused); otherwise only those who can read the community. Everything else, and any failure, is the same 404; the
 * storage key never reaches the browser.
 */
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  if (!communitiesEnabled()) return missing();
  try {
    const { slug } = await context.params;
    const file = await publicCommunityCover(getDb(), slug) ?? await memberCommunityCover(getDb(), await verifiedUser(request), slug);
    if (!file) return missing();
    const url = await getFileStorage(null).presignDownload(file.key, file.name, { inlineImage: file.mime });
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=45", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
  } catch { return missing(); }
}
