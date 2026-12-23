import { communityRoute } from "@/server/community-route";
import { createLinkedDraft, draftOrigins, draftsFrom } from "@/server/linked-drafts";

export const runtime = "nodejs";
type Params = { tenantId: string };
// `?source=…` lists the drafts made from a record; `?target=…` says where a draft came from. POST makes one draft.
export const GET = communityRoute<Params>(({ db, user, params, request }) => {
  const query = Object.fromEntries(new URL(request.url).searchParams);
  return "target" in query ? draftOrigins(db, user, params.tenantId, query) : draftsFrom(db, user, params.tenantId, query);
}, { write: false });
export const POST = communityRoute<Params>(({ db, user, params, body }) => createLinkedDraft(db, user, params.tenantId, body), { write: true, maxJsonBytes: 1024 });
