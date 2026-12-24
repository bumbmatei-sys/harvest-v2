import { getDb } from "@/db/client";
import { listMyAuthorChoices, stopShowingMe } from "@/server/authors";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { readPersonalJson } from "@/server/request-json";

const closed = () => freeCatalogEnabled() ? null : new Response(null, { status: 404 });

export async function GET(request: Request) {
  const gone = closed(); if (gone) return gone;
  try { return Response.json(await listMyAuthorChoices(getDb(), await verifiedUser(request)), { headers: { "Cache-Control": "private, no-store" } }); }
  catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request) {
  const gone = closed(); if (gone) return gone;
  try {
    verifyOrigin(request);
    return Response.json(await stopShowingMe(getDb(), await verifiedUser(request), await readPersonalJson(request)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
