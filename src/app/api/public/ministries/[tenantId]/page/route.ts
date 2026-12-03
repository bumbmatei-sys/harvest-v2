import { catalogRoute } from "@/server/free-catalog-route";
import { publicCreatorPage } from "@/server/creator-page";
import { throttlePublicRead } from "@/server/public-read-limit";

export const GET = catalogRoute<{ tenantId: string }>(async (db, _user, { tenantId }, request) =>
  await throttlePublicRead(request, "creator-page") ?? publicCreatorPage(db, tenantId, Object.fromEntries(new URL(request.url).searchParams)), "public");
