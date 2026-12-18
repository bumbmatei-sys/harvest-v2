import { inboxJson, inboxResponse, type InboxContext } from "@/server/social/inbox-http";
import { changeNotes, conversationNotes } from "@/server/inbox/service";

export const runtime = "nodejs";

export function GET(request: Request, context: InboxContext<{ id: string }>) {
  return inboxResponse(request, context, false, (db, user, { tenantId, id }, deps) => conversationNotes(db, user, tenantId, id, deps));
}
export function POST(request: Request, context: InboxContext<{ id: string }>) {
  return inboxResponse(request, context, true, async (db, user, { tenantId, id }, deps) => changeNotes(db, user, tenantId, id, await inboxJson(request), deps));
}
