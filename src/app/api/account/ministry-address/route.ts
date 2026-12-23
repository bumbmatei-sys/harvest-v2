import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { checkNewMinistryHandle } from "@/server/link-in-bio";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";

export const runtime = "nodejs";

/** Is this public address free for a ministry about to be created? Signed-in only; says yes or no, never who has it. */
export async function GET(request: Request) {
  try {
    if (!linkInBioEnabled()) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    const userId = await verifiedUser(request);
    return Response.json(await checkNewMinistryHandle(getDb(), userId, new URL(request.url).searchParams.get("handle") ?? ""), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
