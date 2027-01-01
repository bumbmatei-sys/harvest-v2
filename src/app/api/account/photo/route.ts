import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { readBoundedBytes } from "@/server/request-json";
import { photoUploadLimit, removeAccountPhoto, setAccountPhoto } from "@/server/account-photo";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };

/** The photo is the raw request body: a WebP or JPEG of at most 256 KB, resized in the browser and checked here by a strict parse of its bytes. */
export async function PUT(request: Request) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await setAccountPhoto(getDb(), user, await readBoundedBytes(request, photoUploadLimit)), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request) {
  try {
    verifyOrigin(request);
    return Response.json(await removeAccountPhoto(getDb(), await verifiedUser(request)), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
