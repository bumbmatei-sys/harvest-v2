import { throttleExport } from "@/server/export-limit";
import { csvResponse } from "@/server/csv-response";
import { fundraisingRoute } from "@/server/fundraising-route";
import { exportGifts } from "@/server/giving-export";
import { searchParamsRecord } from "@/server/http";

export const runtime = "nodejs";

export const GET = fundraisingRoute<{ tenantId: string }>(
  async (db, user, { tenantId }, request) =>
    await throttleExport(user) ?? csvResponse("gifts.csv", await exportGifts(db, user, tenantId, searchParamsRecord(request.url))),
  "read",
);
