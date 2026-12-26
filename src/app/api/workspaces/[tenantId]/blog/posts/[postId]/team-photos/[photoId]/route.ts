import { getDb } from "@/db/client";
import { blogEnabled } from "@/server/blog-mode";
import { removeTeamPhotoAsStaff, teamPhotoForStaff } from "@/server/blog-team";
import { blogRoute } from "@/server/blog-route";
import { errorResponse, verifiedSessionUser } from "@/server/http";
import { pictureResponse } from "@/server/picture-response";

export const runtime = "nodejs";

/** A team photo for the staff who choose: only one of this report's trip. */
export async function GET(request: Request, context: { params: Promise<{ tenantId: string; postId: string; photoId: string }> }) {
  if (!blogEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedSessionUser(request), { tenantId, postId, photoId } = await context.params;
    return pictureResponse(await teamPhotoForStaff(getDb(), user.id, tenantId, postId, photoId));
  } catch (error) { return errorResponse(error); }
}

/** An owner or admin removes the photo, out of the report too. */
export const DELETE = blogRoute<{ tenantId: string; postId: string; photoId: string }>(({ db, user, params }) => removeTeamPhotoAsStaff(db, user, params.tenantId, params.postId, params.photoId), true);
