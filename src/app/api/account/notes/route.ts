import { getDb } from "@/db/client";
import { loadNotes } from "@/app/account/notes/load";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { listNotes, writeNote } from "@/server/personal-notes";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { readPersonalJson } from "@/server/request-json";

// A note holds up to 100,000 characters.
const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request), query = new URL(request.url).searchParams;
    // `rows`: the list as the desktop pane beside an open note draws it.
    if (query.has("rows")) { const { rows, folders } = await loadNotes(user); return Response.json({ rows, folders }, { headers }); }
    return Response.json(await listNotes(getDb(), user, query), { headers });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await writeNote(getDb(), user, await readPersonalJson(request, 700_000)), { headers });
  } catch (error) { return errorResponse(error); }
}
