import { fundraisingRoute } from "@/server/fundraising-route";
import { searchParamsRecord } from "@/server/http";
import { listMinistryLedger } from "@/server/ministry-ledger";

export const runtime = "nodejs";

export const GET = fundraisingRoute<{ tenantId: string }>(
  (db, user, { tenantId }, request) => listMinistryLedger(db, user, tenantId, searchParamsRecord(request.url)),
  "read",
);
