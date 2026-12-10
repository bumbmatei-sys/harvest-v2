import { recordGeneralGift } from "@/server/fundraising";
import { fundraisingRoute, idempotencyHeader } from "@/server/fundraising-route";

export const POST = fundraisingRoute<{ tenantId: string }>(
  async (db, user, { tenantId }, request) => recordGeneralGift(db, user, tenantId, await request.json(), idempotencyHeader(request)), "write",
);

export const runtime = "nodejs";
