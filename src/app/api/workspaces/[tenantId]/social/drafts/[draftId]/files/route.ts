import { readDraftFiles } from "@/server/social/drafts";
import { publishResponse } from "@/server/social/publish-http";
import { getFileStorage } from "@/server/storage";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string; draftId: string }> };

export function GET(request: Request, context: Context) {
  return publishResponse(request, context, false, (db, user, { tenantId, draftId }, deps) =>
    readDraftFiles(db, () => getFileStorage(user), user, tenantId, draftId, deps));
}
