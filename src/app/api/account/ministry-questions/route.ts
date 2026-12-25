import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { answerMinistryQuestion } from "@/server/follow-up-offers";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { readPersonalJson } from "@/server/request-json";

export const runtime = "nodejs";

/** { id, yes }: the signed-in person's one answer to a ministry's question. */
export async function POST(request: Request) {
  if (!communitiesEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await answerMinistryQuestion(getDb(), user, await readPersonalJson(request)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
