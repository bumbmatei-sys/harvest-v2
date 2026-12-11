import { fundraisingRoute } from "@/server/fundraising-route";
import { readReceiptFooter, saveReceiptFooter } from "@/server/giving-receipts";

export const GET = fundraisingRoute<{ tenantId: string }>(
  (db, user, { tenantId }) => readReceiptFooter(db, user, tenantId), "read",
);
export const PUT = fundraisingRoute<{ tenantId: string }>(
  async (db, user, { tenantId }, request) => saveReceiptFooter(db, user, tenantId, await request.json()), "write",
);

export const runtime = "nodejs";
