import { blogRoute } from "@/server/blog-route";
import { readThrough } from "@/server/blog-album";
import { chooseTeamPhotos, storeThrough, teamChoices } from "@/server/blog-team";
import { getFileStorage } from "@/server/storage";

export const runtime = "nodejs";
type Params = { tenantId: string; postId: string };
const storage = () => getFileStorage(null);
export const GET = blogRoute<Params>(({ db, user, params }) => teamChoices(db, user, params.tenantId, params.postId), false);
export const PUT = blogRoute<Params>(({ db, user, params, body }) => chooseTeamPhotos(db, user, params.tenantId, params.postId, body, storeThrough(storage), readThrough(storage)), true);
