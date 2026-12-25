import { getDb } from "@/db/client";
import { legalPagesEnabled } from "@/lib/legal-mode";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { agreeToLegal } from "@/server/legal";

export const runtime = "nodejs";

/** "I agree" to the current texts, for the signed-in person only. Off with the legal pages switch. */
export async function POST(request: Request) {
  if (!legalPagesEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    await agreeToLegal(getDb(), await verifiedUser(request));
    return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
