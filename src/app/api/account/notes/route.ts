import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { listNotes, writeNote } from "@/server/personal-notes";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request);
    return Response.json(await listNotes(getDb(), user, new URL(request.url).searchParams), { headers });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await writeNote(getDb(), user, await request.json()), { headers });
  } catch (error) { return errorResponse(error); }
}
