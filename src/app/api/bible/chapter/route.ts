import { bibleResponse } from "@/server/bible-http";
import { chapterQuery, readBibleChapter } from "@/server/bible-text";

export const runtime = "nodejs";

export function GET(request: Request) {
  return bibleResponse(request, (db, params) => readBibleChapter(db, chapterQuery.parse(params)));
}
