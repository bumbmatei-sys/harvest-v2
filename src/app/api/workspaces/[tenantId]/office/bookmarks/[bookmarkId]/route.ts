import { browserRoute, removeBookmark, renameBookmark } from "@/server/office-browser";

type Params = { tenantId: string; bookmarkId: string };
export const PATCH = browserRoute<Params>(async ({ db, user, params, body }) => ({ bookmark: await renameBookmark(db, user, params.tenantId, params.bookmarkId, body) }), true);
export const DELETE = browserRoute<Params>(({ db, user, params }) => removeBookmark(db, user, params.tenantId, params.bookmarkId), true);
