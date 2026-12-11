import { fundraisingRoute, idempotencyHeader } from "@/server/fundraising-route";
import { createMinistryExpense } from "@/server/ministry-ledger";

export const runtime = "nodejs";

export const POST = fundraisingRoute<{ tenantId: string }>(
  async (db, user, { tenantId }, request) => createMinistryExpense(db, user, tenantId, await request.json(), idempotencyHeader(request)),
  "write",
);
