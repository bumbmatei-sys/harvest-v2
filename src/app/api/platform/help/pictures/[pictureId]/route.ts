import { pictureKind } from "@/lib/picture-kind";
import { errorResponse } from "@/server/http";
import { requireStaff } from "@/server/platform/require-staff";
import { staffPicture, staffRemove } from "@/server/help-staff";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const picture = (bytes: Buffer) => new Response(new Uint8Array(bytes), { headers: { ...noStore, "Content-Type": pictureKind(bytes)?.mime ?? "application/octet-stream", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff" } });
type Context = { params: Promise<{ pictureId: string }> };

/** Each opening is written to the staff audit. */
export async function GET(request: Request, context: Context) {
  try {
    const { db, user } = await requireStaff(request, "answer");
    return picture(await staffPicture(db, user, (await context.params).pictureId));
  } catch (error) { return errorResponse(error); }
}
export async function DELETE(request: Request, context: Context) {
  try {
    const { db, user } = await requireStaff(request, "answer");
    return Response.json(await staffRemove(db, user, "picture", (await context.params).pictureId), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
