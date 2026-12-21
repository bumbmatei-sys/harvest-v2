import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { addPersonalPin, listPersonalPins, removePersonalPin } from "@/server/personal-pins";

const headers = { "Cache-Control": "private, no-store" };
function failure(error: unknown) {
  const response = errorResponse(error);
  response.headers.set("Cache-Control", headers["Cache-Control"]);
  return response;
}

export async function GET(request: Request) {
  try {
    const user = await verifiedUser(request);
    return Response.json({ pins: await listPersonalPins(getDb(), user) }, { headers });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await addPersonalPin(getDb(), user, await request.json()), { headers });
  } catch (error) { return failure(error); }
}

export async function DELETE(request: Request) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await removePersonalPin(getDb(), user, await request.json()), { headers });
  } catch (error) { return failure(error); }
}
