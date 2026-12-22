import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { errorResponse, verifiedUser } from "@/server/http";
import { personalNoticeSummary } from "@/server/personal-notices";

/** Most notices listed at once, as on the Notifications page (each community's bell list holds up to 30). */
const shownNotices = 60;

/** The signed-in person's notices across their joined communities, read when the header bell opens its sheet. Never cached. */
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await verifiedUser(request);
    const summary = communitiesEnabled() ? await personalNoticeSummary(getDb(), user, shownNotices) : { unread: 0, items: [], unreadBySlug: {} };
    return Response.json({ unread: summary.unread, items: summary.items, unreadBySlug: summary.unreadBySlug }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
