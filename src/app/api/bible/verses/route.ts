import { bibleResponse } from "@/server/bible-http";
import { rangeQuery, readBibleRange } from "@/server/bible-text";

export const runtime = "nodejs";

export function GET(request: Request) {
  return bibleResponse(request, (db, params) => readBibleRange(db, rangeQuery.parse(params)));
}
