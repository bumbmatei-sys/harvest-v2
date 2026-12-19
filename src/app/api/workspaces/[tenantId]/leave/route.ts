import { z } from "zod";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { leaveMinistry } from "@/server/access";

type Context = { params: Promise<{ tenantId: string }> };

// The signed-in person leaves this ministry. The last owner is refused (409): ownership is transferred first.
export async function POST(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request);
    const { tenantId } = await context.params;
    return Response.json(await leaveMinistry(getDb(), userId, z.uuid().parse(tenantId)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
