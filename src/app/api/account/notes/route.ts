import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { listNotes, writeNote } from "@/server/personal-notes";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  try {
    const user = await verifiedUser(request);
    return Response.json(await listNotes(getDb(), user, new URL(request.url).searchParams), { headers });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await writeNote(getDb(), user, await request.json()), { headers });
  } catch (error) { return errorResponse(error); }
}
