import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { pinToHome, unpinFromHome } from "@/server/home-pins";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { AccessError } from "@/server/permissions";
import { readBoundedJson } from "@/server/request-json";

/** The signed-in person's own Home pins in this ministry. Same-origin writes, never cached. */
export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };

async function write(request: Request, { params }: Context, run: typeof pinToHome) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId } = await params;
    const input = await readBoundedJson(request, 256, () => new AccessError(413, message("Errors.checkTheSuppliedDetails")));
    await run(getDb(), user, tenantId, input);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
export const PUT = (request: Request, context: Context) => write(request, context, pinToHome);
export const DELETE = (request: Request, context: Context) => write(request, context, unpinFromHome);
