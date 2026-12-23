import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { personalNoticeSummary } from "@/server/personal-notices";
import { communitiesEnabled } from "@/server/communities-mode";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { duePlanReminders } from "@/server/reading-plans";

/** How many notices the signed-in person has unread across their joined communities (the personal header's bell dot), asked after hydration. Never cached. */
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!communitiesEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request);
    // Plan reminders due today count with the community notices; a failed read of them never takes the dot away.
    const plans = bibleScreensEnabled() ? await duePlanReminders(getDb(), user).catch(() => []) : [];
    return Response.json({ unread: (await personalNoticeSummary(getDb(), user, 0)).unread + plans.length }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
