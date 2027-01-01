import { throttleExport } from "@/server/export-limit";
import { csvResponse } from "@/server/csv-response";
import { fundraisingRoute } from "@/server/fundraising-route";
import { searchParamsRecord } from "@/server/http";
import { exportMinistryLedger } from "@/server/ministry-ledger";

export const runtime = "nodejs";

export const GET = fundraisingRoute<{ tenantId: string }>(
  async (db, user, { tenantId }, request) =>
    await throttleExport(user) ?? csvResponse("ministry-ledger.csv", await exportMinistryLedger(db, user, tenantId, searchParamsRecord(request.url))),
  "read",
);
