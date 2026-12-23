import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { listBibleSaved, removeBibleSaved, saveBibleItem } from "@/server/personal-bible";
import { AccessError } from "@/server/permissions";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { readPersonalJson } from "@/server/request-json";

const headers = { "Cache-Control": "private, no-store" };
function failure(error: unknown) {
  const response = errorResponse(error);
  response.headers.set("Cache-Control", headers["Cache-Control"]);
  return response;
}

export async function GET(request: Request) {
  if (!bibleScreensEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request), params = new URL(request.url).searchParams;
    if (new Set(params.keys()).size !== params.size) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
    return Response.json({ saved: await listBibleSaved(getDb(), user, Object.fromEntries(params)) }, { headers });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  if (!bibleScreensEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await saveBibleItem(getDb(), user, await readPersonalJson(request)), { headers });
  } catch (error) { return failure(error); }
}

export async function DELETE(request: Request) {
  if (!bibleScreensEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await removeBibleSaved(getDb(), user, await readPersonalJson(request)), { headers });
  } catch (error) { return failure(error); }
}
