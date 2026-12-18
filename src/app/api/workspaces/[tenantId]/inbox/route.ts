import { inboxJson, inboxResponse, type InboxContext } from "@/server/social/inbox-http";
import { listConversations } from "@/server/inbox/service";

export const runtime = "nodejs";

export function POST(request: Request, context: InboxContext) {
  return inboxResponse(request, context, false, async (db, user, { tenantId }) => listConversations(db, user, tenantId, await inboxJson(request)));
}
