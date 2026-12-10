import { fundraisingRoute } from "@/server/fundraising-route";
import { donorGivingHistory } from "@/server/giving-history";

export const GET = fundraisingRoute<{ tenantId: string; contactId: string }>(
  (db, user, { tenantId, contactId }) => donorGivingHistory(db, user, tenantId, contactId), "read",
);

export const runtime = "nodejs";
