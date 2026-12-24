import { communityRoute } from "@/server/community-route";
import { changeLinkedDraft, sourceChange } from "@/server/linked-draft-changes";
import { createLinkedDraft, draftOrigins, draftsFrom } from "@/server/linked-drafts";

export const runtime = "nodejs";
type Params = { tenantId: string };
// `?source=…` lists the drafts made from a record; `?target=…` says where a draft came from; `?change=…` what changed in a source.
// POST makes one draft; PATCH uses the new words, keeps the draft, or undoes that.
export const GET = communityRoute<Params>(({ db, user, params, request }) => {
  const query = Object.fromEntries(new URL(request.url).searchParams);
  if ("change" in query) return sourceChange(db, user, params.tenantId, { linkId: query.change });
  return "target" in query ? draftOrigins(db, user, params.tenantId, query) : draftsFrom(db, user, params.tenantId, query);
}, { write: false });
export const POST = communityRoute<Params>(({ db, user, params, body }) => createLinkedDraft(db, user, params.tenantId, body), { write: true, maxJsonBytes: 1024 });
export const PATCH = communityRoute<Params>(({ db, user, params, body }) => changeLinkedDraft(db, user, params.tenantId, body),
  // Undo sends the previous draft back, so this takes as much as a course editor's save.
  { write: true, maxJsonBytes: 2_000_000 });
