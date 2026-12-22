import { churchStaffBody, churchStaffResponse, staffDecideChurch } from "@/server/platform/church-directory";
export const runtime = "nodejs";
// Reject a claim or suspend a listing with a reason, or dismiss its reports. Staff admins only; audited.
export async function POST(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await context.params;
  return churchStaffResponse(request, true, async (db, user) => staffDecideChurch(db, user, tenantId, await churchStaffBody(request)));
}
