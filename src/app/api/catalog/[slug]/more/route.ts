import { catalogRoute } from "@/server/free-catalog-route";
import { moreFromCreator } from "@/server/creator-page";
import { throttlePublicRead } from "@/server/public-read-limit";

export const GET = catalogRoute<{ slug: string }>(async (db, _user, { slug }, request) =>
  await throttlePublicRead(request, "creator-page") ?? moreFromCreator(db, slug, Object.fromEntries(new URL(request.url).searchParams)), "public");
