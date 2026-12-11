import { docsRoute } from "@/server/docs-route";
import { copyDocPageToBlog } from "@/server/docs-to-blog";

type Params = { tenantId: string; docId: string };
/** Copies one page of the doc into a new blog article draft (Schedule as blog). */
export const POST = docsRoute<Params>(({ db, user, params, body }) => copyDocPageToBlog(db, user, params.tenantId, params.docId, body), true);
