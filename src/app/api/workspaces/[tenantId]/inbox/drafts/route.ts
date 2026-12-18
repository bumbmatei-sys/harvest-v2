import { inboxJson, inboxResponse, type InboxContext } from "@/server/social/inbox-http";
import { listDrafts, saveDraft } from "@/server/inbox/service";

export const runtime = "nodejs";

export function GET(request: Request, context: InboxContext) {
  return inboxResponse(request, context, false, (db, user, { tenantId }) => listDrafts(db, user, tenantId));
}
export function POST(request: Request, context: InboxContext) {
  return inboxResponse(request, context, true, async (db, user, { tenantId }) => saveDraft(db, user, tenantId, await inboxJson(request)));
}
