import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { gonePicture, pictureWasDeleted } from "@/server/files/gone";
import { filePicture } from "@/server/files/service";
import { getFileStorage } from "@/server/storage";
import { AccessError } from "@/server/permissions";
import { message } from "@/i18n/messages";
export const runtime = "nodejs";
/**
 * The bytes of one stored picture from our own address, so the page can read them: the storage only takes uploads from a browser. Same rights as the
 * download; pictures only, never cached.
 */
export async function GET(request: Request, context: { params: Promise<{ tenantId: string; fileId: string }> }) {
  let asked = "";
  try {
    const userId = await verifiedUser(request);
    const { tenantId, fileId } = await context.params;
    asked = fileId;
    const picture = await filePicture(getDb(), getFileStorage(userId), userId, tenantId, fileId);
    const stored = await fetch(picture.url, { cache: "no-store" });
    if (!stored.ok || !stored.body) throw new AccessError(404, message("Errors.fileNotFound"));
    return new Response(stored.body, { headers: { "Content-Type": picture.mime, "Content-Length": String(picture.size), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": "attachment" } });
  } catch (error) { return await pictureWasDeleted(getDb(), asked).catch(() => false) ? gonePicture() : errorResponse(error); }
}
