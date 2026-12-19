import { communityRoute } from "@/server/community-route";
import { getCommunityCoverUrl, setCommunityCover } from "@/server/community-pictures";
import { imageStorage } from "@/server/storage";

export const runtime = "nodejs";
type Params = { tenantId: string; communityId: string };
// The shared cover picker's routes for the community's hero cover: GET the signed preview address, PUT choose or clear the cover.
export const GET = communityRoute<Params>(({ db, user, params }) => getCommunityCoverUrl(db, user, params, imageStorage()), { write: false });
export const PUT = communityRoute<Params>(({ db, user, params, body }) => setCommunityCover(db, user, params, body), { write: true });
