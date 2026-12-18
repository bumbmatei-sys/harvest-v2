import { inboxJson, inboxResponse, type InboxContext } from "@/server/social/inbox-http";
import { changeConversation } from "@/server/inbox/service";

export const runtime = "nodejs";

export function PATCH(request: Request, context: InboxContext<{ id: string }>) {
  return inboxResponse(request, context, true, async (db, user, { tenantId, id }, deps) => changeConversation(db, user, tenantId, id, await inboxJson(request), deps));
}
