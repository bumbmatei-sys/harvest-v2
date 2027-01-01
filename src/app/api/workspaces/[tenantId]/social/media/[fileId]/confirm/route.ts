import { inspectSocialMedia, inspectsSocialMedia } from "@/server/files/social-inspect";
import { confirmSocialUpload } from "@/server/files/social-upload";
import { publishResponse } from "@/server/social/publish-http";
import { getFileStorage, openPrivateFile } from "@/server/storage";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; fileId: string }> };

export function POST(request: Request, context: Context) {
  return publishResponse(request, context, true, async (db, user, { tenantId, fileId }, deps) =>
    confirmSocialUpload(db, user, tenantId, fileId, await request.json(), {
      storage: getFileStorage(user), inspects: inspectsSocialMedia, inspectMedia: (file) => inspectSocialMedia(openPrivateFile, file),
    }, deps));
}
