import { communityRoute } from "@/server/community-route";
import { getCommunityPictureUrl, setCommunityPicture } from "@/server/community-pictures";
import { imageStorage } from "@/server/storage";

export const runtime = "nodejs";
type Params = { tenantId: string; communityId: string };
// The shared cover picker's routes (event covers): GET the signed preview address, PUT choose or clear the picture.
export const GET = communityRoute<Params>(({ db, user, params }) => getCommunityPictureUrl(db, user, params, imageStorage()), { write: false });
export const PUT = communityRoute<Params>(({ db, user, params, body }) => setCommunityPicture(db, user, params, body), { write: true });
