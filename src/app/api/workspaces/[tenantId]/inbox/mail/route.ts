import { inboxJson, inboxResponse, type InboxContext } from "@/server/social/inbox-http";
import { ingestMailThreads } from "@/server/inbox/service";

export const runtime = "nodejs";

export function POST(request: Request, context: InboxContext) {
  return inboxResponse(request, context, true, async (db, user, { tenantId }) => ingestMailThreads(db, user, tenantId, await inboxJson(request)));
}
