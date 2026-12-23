import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { addPersonalPin, listPersonalPins, removePersonalPin } from "@/server/personal-pins";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { readPersonalJson } from "@/server/request-json";

const headers = { "Cache-Control": "private, no-store" };
function failure(error: unknown) {
  const response = errorResponse(error);
  response.headers.set("Cache-Control", headers["Cache-Control"]);
  return response;
}

export async function GET(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request);
    return Response.json({ pins: await listPersonalPins(getDb(), user) }, { headers });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await addPersonalPin(getDb(), user, await readPersonalJson(request)), { headers });
  } catch (error) { return failure(error); }
}

export async function DELETE(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await removePersonalPin(getDb(), user, await readPersonalJson(request)), { headers });
  } catch (error) { return failure(error); }
}
