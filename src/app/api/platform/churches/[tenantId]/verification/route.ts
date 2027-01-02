import { churchStaffBody, churchStaffResponse, staffVerifyChurch } from "@/server/platform/church-directory";
export const runtime = "nodejs";
// Verify or unverify one church directory listing, `{ "verified": true | false }`. Staff admins only; audited.
export async function PUT(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await context.params;
  return churchStaffResponse(request, true, async (db, user) => staffVerifyChurch(db, user, tenantId, await churchStaffBody(request), { screen: true }));
}
