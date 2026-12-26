import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { readBoundedBytes } from "@/server/request-json";
import { addPicture } from "@/server/help";
import { helpLimits } from "@/lib/help";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };

/** The picture is the raw request body: a plain WebP made in the browser. */
export async function POST(request: Request, context: { params: Promise<{ reportId: string }> }) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { reportId } = await context.params;
    return Response.json(await addPicture(getDb(), user, reportId, await readBoundedBytes(request, helpLimits.pictureBytes)), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
