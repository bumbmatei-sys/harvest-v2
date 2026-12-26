import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { readPersonalJson } from "@/server/request-json";
import { changeOwnServing, respondToServing, servingMine } from "@/server/serving";

const headers = { "Cache-Control": "private, no-store" };

// The signed-in person's own serving and pending invitations. Opening this changes nothing.
export async function GET(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    return Response.json(await servingMine(getDb(), await verifiedUser(request)), { headers });
  } catch (error) { return errorResponse(error); }
}
// Accept or decline an invitation ({ id, action, adult }).
export async function POST(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await respondToServing(getDb(), user, await readPersonalJson(request)), { headers });
  } catch (error) { return errorResponse(error); }
}
// The person's own serving: leave a team, ask not to serve a shift, mark a date.
export async function PUT(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await changeOwnServing(getDb(), user, await readPersonalJson(request)), { headers });
  } catch (error) { return errorResponse(error); }
}
