import { recordGeneralGift } from "@/server/fundraising";
import { fundraisingRoute, idempotencyHeader } from "@/server/fundraising-route";
import { listGifts } from "@/server/giving-history";
import { searchParamsRecord } from "@/server/http";

export const GET = fundraisingRoute<{ tenantId: string }>(
  (db, user, { tenantId }, request) => listGifts(db, user, tenantId, searchParamsRecord(request.url)), "read",
);

export const POST = fundraisingRoute<{ tenantId: string }>(
  async (db, user, { tenantId }, request) => recordGeneralGift(db, user, tenantId, await request.json(), idempotencyHeader(request)), "write",
);

export const runtime = "nodejs";
