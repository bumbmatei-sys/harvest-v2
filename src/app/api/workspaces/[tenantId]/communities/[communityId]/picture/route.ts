import { communityRoute } from "@/server/community-route";
import { communityPictureRedirect } from "@/server/community-pictures";
import { imageStorage } from "@/server/storage";

export const runtime = "nodejs";
type Params = { tenantId: string; communityId: string };
/** The community picture as an image address for lists: a short redirect to a one-minute signed address (0188). */
export const GET = communityRoute<Params>(({ db, user, params }) => communityPictureRedirect(db, user, params, imageStorage()), { write: false });
