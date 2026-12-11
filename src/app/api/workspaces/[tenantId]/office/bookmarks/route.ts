import { addBookmark, browserRoute, browserState } from "@/server/office-browser";

type Params = { tenantId: string };
/** The person's own Browser bookmarks and notice state in this ministry. */
export const GET = browserRoute<Params>(({ db, user, params }) => browserState(db, user, params.tenantId), false);
export const POST = browserRoute<Params>(async ({ db, user, params, body }) => ({ bookmark: await addBookmark(db, user, params.tenantId, body) }), true);
