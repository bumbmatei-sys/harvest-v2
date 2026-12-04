import { communityRoute } from "@/server/community-route";
import { confirmCommunityPictureUpload } from "@/server/community-pictures";
import { getStorage } from "@/server/storage";

export const runtime = "nodejs";
type Params = { tenantId: string; communityId: string; fileId: string };
export const POST = communityRoute<Params>(({ db, user, params }) => confirmCommunityPictureUpload(db, user, params, params.fileId, getStorage), { write: true });
