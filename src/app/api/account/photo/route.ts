import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { photoUploadLimit, removeAccountPhoto, setAccountPhoto } from "@/server/account-photo";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };

/** The photo is the raw request body (image/jpeg, image/png or image/webp, up to 5 MB). */
export async function PUT(request: Request) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    if (Number(request.headers.get("content-length") ?? 0) > photoUploadLimit) return Response.json({ error: "too_large" }, { status: 413, headers: noStore });
    return Response.json(await setAccountPhoto(getDb(), user, Buffer.from(await request.arrayBuffer())), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request) {
  try {
    verifyOrigin(request);
    return Response.json(await removeAccountPhoto(getDb(), await verifiedUser(request)), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
