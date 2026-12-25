import { blogRoute } from "@/server/blog-route";
import { readAlbum, readThrough, saveAlbum } from "@/server/blog-album";
import { getFileStorage } from "@/server/storage";

export const runtime = "nodejs";
type Params = { tenantId: string; postId: string };
export const GET = blogRoute<Params>(({ db, user, params }) => readAlbum(db, user, params.tenantId, params.postId), false);
export const PUT = blogRoute<Params>(({ db, user, params, body }) => saveAlbum(db, user, params.tenantId, params.postId, body, readThrough(() => getFileStorage(null))), true);
