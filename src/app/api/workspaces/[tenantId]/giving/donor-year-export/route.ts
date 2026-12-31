import { throttleExport } from "@/server/export-limit";
import { csvResponse } from "@/server/csv-response";
import { fundraisingRoute } from "@/server/fundraising-route";
import { exportDonorYear } from "@/server/giving-export";
import { searchParamsRecord } from "@/server/http";

export const runtime = "nodejs";

export const GET = fundraisingRoute<{ tenantId: string }>(
  async (db, user, { tenantId }, request) =>
    await throttleExport(user) ?? csvResponse(`gifts-by-donor-${Number(new URL(request.url).searchParams.get("year")) || ""}.csv`, await exportDonorYear(db, user, tenantId, searchParamsRecord(request.url))),
  "read",
);
