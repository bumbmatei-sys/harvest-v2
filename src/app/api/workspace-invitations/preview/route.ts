import { z } from "zod";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { previewInvitation } from "@/server/access";

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request);
    const body = z.object({ token: z.unknown() }).parse(await request.json());
    return Response.json(await previewInvitation(getDb(), userId, body.token), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
