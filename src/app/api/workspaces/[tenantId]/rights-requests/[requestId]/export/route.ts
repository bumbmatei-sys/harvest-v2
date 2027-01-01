import { throttleExport } from "@/server/export-limit";
import { getDb } from "@/db/client";
import { contactExportFileName, exportContactForRequest } from "@/server/crm-rights-export";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; requestId: string }> };

/** Staff-assisted access or portability export for the one person a verified rights request names. POST, because each export is audited. */
export async function POST(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request), { tenantId, requestId } = await params, now = new Date();
    const limited = await throttleExport(user);
    if (limited) return limited;
    const data = await exportContactForRequest(getDb(), user, tenantId, requestId, now);
    return new Response(JSON.stringify(data, null, 2), { headers: {
      "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="${contactExportFileName(now)}"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    const response = errorResponse(error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
