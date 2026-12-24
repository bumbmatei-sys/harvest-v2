import { getDb } from "@/db/client";
import { getAuth } from "@/server/auth-instance";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { planCoverUrl } from "@/server/reading-plan-covers";
import { getFileStorage } from "@/server/storage";

export const runtime = "nodejs";
const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
/**
 * A plan's cover: a short redirect to a signed address. The approved cover for anyone; `?draft=1` the draft's, for the ministry's and Harvest's
 * staff (the database checks). The storage key never reaches the browser.
 */
export async function GET(request: Request, context: { params: Promise<{ planId: string }> }) {
  if (!bibleScreensEnabled()) return missing();
  try {
    const draft = new URL(request.url).searchParams.get("draft") === "1";
    const user = draft ? (await getAuth().api.getSession({ headers: request.headers }))?.user.id ?? null : null;
    if (draft && !user) return missing();
    const url = await planCoverUrl(getDb(), user, (await context.params).planId, draft, () => getFileStorage(null));
    if (!url) return missing();
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=50", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
  } catch { return missing(); }
}
