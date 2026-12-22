import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { uploadBibleSaved } from "@/server/personal-bible";
import { bibleScreensEnabled } from "@/server/bible-mode";

export async function POST(request: Request) {
  if (!bibleScreensEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await uploadBibleSaved(getDb(), user, await request.json()), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const response = errorResponse(error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
