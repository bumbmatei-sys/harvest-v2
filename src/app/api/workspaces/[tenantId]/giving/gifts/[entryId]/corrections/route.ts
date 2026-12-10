import { correctGeneralGift } from "@/server/fundraising";
import { fundraisingRoute, idempotencyHeader } from "@/server/fundraising-route";

export const POST = fundraisingRoute<{ tenantId: string; entryId: string }>(
  async (db, user, { tenantId, entryId }, request) => correctGeneralGift(db, user, tenantId, entryId, await request.json(), idempotencyHeader(request)), "write",
);

export const runtime = "nodejs";
