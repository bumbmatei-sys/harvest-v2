import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { personalNoticeSummary } from "@/server/personal-notices";

/** How many notices the signed-in person has unread across their joined communities (the personal header's bell dot), asked after hydration. Never cached. */
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await verifiedUser(request);
    return Response.json({ unread: (await personalNoticeSummary(getDb(), user, 0)).unread }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
