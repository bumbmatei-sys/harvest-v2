import { fundraisingRoute } from "@/server/fundraising-route";
import { changeMinistryExpense } from "@/server/ministry-ledger";

export const runtime = "nodejs";

export const PATCH = fundraisingRoute<{ tenantId: string; expenseId: string }>(
  async (db, user, { tenantId, expenseId }, request) => changeMinistryExpense(db, user, tenantId, expenseId, await request.json()),
  "write",
);
