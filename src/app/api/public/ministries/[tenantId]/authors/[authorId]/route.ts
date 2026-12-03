import { catalogRoute } from "@/server/free-catalog-route";
import { publicAuthorPage } from "@/server/creator-page";
import { throttlePublicRead } from "@/server/public-read-limit";

export const GET = catalogRoute<{ tenantId: string; authorId: string }>(async (db, _user, { tenantId, authorId }, request) =>
  await throttlePublicRead(request, "creator-page") ?? publicAuthorPage(db, tenantId, authorId, Object.fromEntries(new URL(request.url).searchParams)), "public");
