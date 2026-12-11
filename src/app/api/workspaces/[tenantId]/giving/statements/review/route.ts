import { fundraisingRoute } from "@/server/fundraising-route";
import { reviewGivingStatementRows } from "@/server/giving-statements";

export const runtime = "nodejs";

export const POST = fundraisingRoute<{ tenantId: string }>(async (db, user, { tenantId }, request) =>
  reviewGivingStatementRows(db, user, tenantId, await request.json()), "write");
