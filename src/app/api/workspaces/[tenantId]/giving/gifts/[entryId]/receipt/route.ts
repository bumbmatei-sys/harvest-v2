import { fundraisingRoute } from "@/server/fundraising-route";
import { giftReceipt } from "@/server/giving-receipts";
import { givingPdf } from "@/server/giving-receipt-download";

export const GET = fundraisingRoute<{ tenantId: string; entryId: string }>(async (db, user, { tenantId, entryId }, request) => {
  const receipt = await giftReceipt(db, user, tenantId, entryId);
  return new URL(request.url).searchParams.get("format") === "pdf" ? await givingPdf(receipt) : receipt;
}, "read");

export const runtime = "nodejs";
