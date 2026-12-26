import { pictureKind } from "@/lib/picture-kind";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { myPicture } from "@/server/help";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const picture = (bytes: Buffer) => new Response(new Uint8Array(bytes), { headers: { ...noStore, "Content-Type": pictureKind(bytes)?.mime ?? "application/octet-stream", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff" } });

export async function GET(request: Request, context: { params: Promise<{ pictureId: string }> }) {
  try { return picture(await myPicture(getDb(), await verifiedUser(request), (await context.params).pictureId)); } catch (error) { return errorResponse(error); }
}
