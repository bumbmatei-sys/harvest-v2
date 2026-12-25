import { catalogRoute } from "@/server/free-catalog-route";
import { editorSampleSource } from "@/server/catalog-assets";
import { claimSamplePicture } from "@/server/catalog-landing";
import { openPrivateFile } from "@/server/storage";

export const GET = catalogRoute<{ tenantId: string; itemId: string }>((db, user, { tenantId, itemId }) =>
  editorSampleSource(db, user, tenantId, itemId, openPrivateFile), "read");
/** Marks one just-uploaded page picture as a "Look inside" picture. */
export const POST = catalogRoute<{ tenantId: string; itemId: string }>(async (db, user, { tenantId, itemId }, request) =>
  claimSamplePicture(db, user, tenantId, itemId, await request.json()), "write");
