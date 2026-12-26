import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { readAccountPhoto } from "@/server/account-photo";

export const runtime = "nodejs";

/** A person's photo, for them and for people who share a ministry or community with them. The address carries `?v=` so a new photo is a new address. */
export async function GET(request: Request, context: { params: Promise<{ userId: string }> }) {
  try {
    const viewer = await verifiedUser(request);
    const { userId } = await context.params;
    const photo = await readAccountPhoto(getDb(), viewer, userId);
    return new Response(new Uint8Array(photo.bytes), { headers: { "Content-Type": photo.mime, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline", "Content-Security-Policy": "sandbox; default-src 'none'" } });
  } catch (error) { return errorResponse(error); }
}
