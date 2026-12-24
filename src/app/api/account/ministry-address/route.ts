import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { checkNewMinistryHandle } from "@/server/link-in-bio";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";
import { chargeRateLimit } from "@/server/request-rate-limit";

export const runtime = "nodejs";

/** Is this public address free for a ministry about to be created? Signed-in only; says yes or no, never who has it. */
export async function GET(request: Request) {
  try {
    if (!linkInBioEnabled()) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    const userId = await verifiedUser(request);
    // A person typing an address asks a few times; a script asking for many gets told to wait.
    const limit = await chargeRateLimit(getDb(), "ministry-address:", userId, 60, 60_000, Date.now(), Math.random() < 0.02);
    if (limit.limited) return new Response(null, { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
    return Response.json(await checkNewMinistryHandle(getDb(), userId, new URL(request.url).searchParams.get("handle") ?? ""), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
