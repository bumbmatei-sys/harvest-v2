import { getDb } from "@/db/client";
import { formMediaPicture } from "@/server/crm-forms";
import { errorResponse, verifiedUser } from "@/server/http";
import { openPrivateFile } from "@/server/storage";
import { AccessError } from "@/server/permissions";
import { message } from "@/i18n/messages";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };

/** Serves this form's currently attached cover or logo picture to someone with forms permission, without requiring Files access. */
export async function GET(request: Request, context: { params: Promise<{ tenantId: string; formId: string; kind: string }> }) {
  try {
    const userId = await verifiedUser(request);
    const { tenantId, formId, kind } = await context.params;
    if (kind !== "cover" && kind !== "logo") throw new AccessError(404, message("Errors.fileNotFound"));
    const media = await formMediaPicture(getDb(), userId, tenantId, formId, kind);
    const body = await openPrivateFile(media.key);
    if (!body) throw new AccessError(404, message("Errors.fileNotFound"));
    return new Response(body, {
      headers: { ...headers, "Content-Type": media.mime, "Content-Length": String(media.size), "Content-Disposition": "inline" },
    });
  } catch (error) { return errorResponse(error); }
}
