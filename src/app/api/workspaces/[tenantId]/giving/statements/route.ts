import { fundraisingRoute } from "@/server/fundraising-route";
import { listGivingStatementRows, uploadGivingStatement } from "@/server/giving-statements";

export const runtime = "nodejs";

export const GET = fundraisingRoute<{ tenantId: string }>((db, user, { tenantId }, request) =>
  listGivingStatementRows(db, user, tenantId, new URL(request.url).searchParams.get("page")), "read");

export const POST = fundraisingRoute<{ tenantId: string }>((db, user, { tenantId }, request) =>
  uploadGivingStatement(db, user, tenantId, request), "write");
