import { socialDashboardSummary } from "@/server/social/dashboard-summary";
import { inboxResponse, type InboxContext } from "@/server/social/inbox-http";

export function GET(request: Request, context: InboxContext) {
  return inboxResponse(request, context, false, (db, user, { tenantId }, deps) => socialDashboardSummary(db, user, tenantId, deps));
}
