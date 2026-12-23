import { bibleResponse } from "@/server/bible-http";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { getPublishedReadingPlan } from "@/server/reading-plans";

export async function GET(request: Request, context: { params: Promise<{ planId: string }> }) {
  if (!bibleScreensEnabled()) return new Response(null, { status: 404 });
  const { planId } = await context.params;
  return bibleResponse(request, (db) => getPublishedReadingPlan(db, planId));
}
