import { inboxResponse, type InboxContext } from "@/server/social/inbox-http";
import { syncInbox } from "@/server/inbox/service";

export const runtime = "nodejs";

export function POST(request: Request, context: InboxContext) {
  return inboxResponse(request, context, true, (db, user, { tenantId }) => syncInbox(db, user, tenantId));
}
