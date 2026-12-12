import { bibleResponse } from "@/server/bible-http";
import { searchQuery, searchBible } from "@/server/bible-text";

export const runtime = "nodejs";

export function GET(request: Request) {
  return bibleResponse(request, (db, params) => searchBible(db, searchQuery.parse(params)));
}
