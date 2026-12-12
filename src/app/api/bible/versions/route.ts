import { bibleResponse } from "@/server/bible-http";
import { listBibleVersions } from "@/server/bible-text";

export const runtime = "nodejs";

export function GET(request: Request) {
  return bibleResponse(request, listBibleVersions);
}
