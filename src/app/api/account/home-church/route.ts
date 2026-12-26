import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { homeChurch, removeHomeChurch, setHomeChurch } from "@/server/home-church";
import { readBoundedJson } from "@/server/request-json";

const answer = (body: unknown) => Response.json(body, { headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: Request) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404 });
  try { return answer({ homeChurch: await homeChurch(getDb(), await verifiedUser(request)) }); } catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request);
    return answer(await setHomeChurch(getDb(), userId, await readBoundedJson(request, 1_024)));
  } catch (error) { return errorResponse(error); }
}
export async function DELETE(request: Request) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    return answer(await removeHomeChurch(getDb(), await verifiedUser(request)));
  } catch (error) { return errorResponse(error); }
}
