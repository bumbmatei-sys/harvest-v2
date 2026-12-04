import { communityRoute } from "@/server/community-route";
import { createCommunityPictureUpload } from "@/server/community-pictures";
import { getStorage } from "@/server/storage";

export const runtime = "nodejs";
type Params = { tenantId: string; communityId: string };
export const POST = communityRoute<Params>(({ db, user, params, body }) => createCommunityPictureUpload(db, user, params, body, getStorage), { write: true });
