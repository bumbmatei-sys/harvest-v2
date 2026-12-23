import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { listPrayers, writePrayer } from "@/server/personal-prayers";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { readPersonalJson } from "@/server/request-json";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request);
    return Response.json({ prayers: await listPrayers(getDb(), user) }, { headers });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await writePrayer(getDb(), user, await readPersonalJson(request)), { headers });
  } catch (error) { return errorResponse(error); }
}
