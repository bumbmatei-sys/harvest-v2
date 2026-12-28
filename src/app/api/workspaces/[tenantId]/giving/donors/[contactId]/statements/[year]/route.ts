import { fundraisingRoute } from "@/server/fundraising-route";
import { yearlyGivingStatement } from "@/server/giving-receipts";
import { givingPdf } from "@/server/giving-receipt-download";

export const GET = fundraisingRoute<{ tenantId: string; contactId: string; year: string }>(async (db, user, { tenantId, contactId, year }, request) => {
  const statement = await yearlyGivingStatement(db, user, tenantId, contactId, year);
  return new URL(request.url).searchParams.get("format") === "pdf" ? await givingPdf(statement) : statement;
}, "read");

export const runtime = "nodejs";
