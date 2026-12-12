import { bibleResponse } from "@/server/bible-http";
import { versionQuery, listBibleBooks } from "@/server/bible-text";

export const runtime = "nodejs";

export function GET(request: Request) {
  return bibleResponse(request, (db, params) => listBibleBooks(db, versionQuery.parse(params)));
}
