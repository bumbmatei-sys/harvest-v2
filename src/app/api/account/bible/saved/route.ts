import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { listBibleSaved, removeBibleSaved, saveBibleItem } from "@/server/personal-bible";
import { AccessError } from "@/server/permissions";

const headers = { "Cache-Control": "private, no-store" };
function failure(error: unknown) {
  const response = errorResponse(error);
  response.headers.set("Cache-Control", headers["Cache-Control"]);
  return response;
}

export async function GET(request: Request) {
  try {
    const user = await verifiedUser(request), params = new URL(request.url).searchParams;
    if (new Set(params.keys()).size !== params.size) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
    return Response.json({ saved: await listBibleSaved(getDb(), user, Object.fromEntries(params)) }, { headers });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await saveBibleItem(getDb(), user, await request.json()), { headers });
  } catch (error) { return failure(error); }
}

export async function DELETE(request: Request) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await removeBibleSaved(getDb(), user, await request.json()), { headers });
  } catch (error) { return failure(error); }
}
