import { fundraisingRoute } from "@/server/fundraising-route";
import { createGivingRecurrence, listGivingRecurrences } from "@/server/giving-recurrences";

export const GET = fundraisingRoute<{ tenantId: string }>(
  (db, user, { tenantId }) => listGivingRecurrences(db, user, tenantId), "read",
);
export const POST = fundraisingRoute<{ tenantId: string }>(
  async (db, user, { tenantId }, request) => createGivingRecurrence(db, user, tenantId, await request.json(), request.headers.get("Idempotency-Key")), "write",
);

export const runtime = "nodejs";
