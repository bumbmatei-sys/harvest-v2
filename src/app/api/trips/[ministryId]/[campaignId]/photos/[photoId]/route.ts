import { getDb } from "@/db/client";
import { readTeamPhoto, removeTeamPhoto } from "@/server/blog-team";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { pictureResponse } from "@/server/picture-response";

export const runtime = "nodejs";
type Context = { params: Promise<{ ministryId: string; campaignId: string; photoId: string }> };

/** The person's own photo: its bytes, or gone. Anyone else's is "not found". */
export async function GET(request: Request, context: Context) {
  try {
    const user = await verifiedUser(request), { ministryId, campaignId, photoId } = await context.params;
    return pictureResponse(await readTeamPhoto(getDb(), user, ministryId, campaignId, photoId));
  } catch (error) { return errorResponse(error); }
}
export async function DELETE(request: Request, context: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { ministryId, campaignId, photoId } = await context.params;
    return Response.json(await removeTeamPhoto(getDb(), user, ministryId, campaignId, photoId), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
