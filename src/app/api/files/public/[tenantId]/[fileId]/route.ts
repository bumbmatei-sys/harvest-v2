import { getDb } from "@/db/client";
import { errorResponse } from "@/server/http";
import { gonePicture, pictureWasDeleted } from "@/server/files/gone";
import { publicDownload } from "@/server/files/service";
import { getFileStorage } from "@/server/storage";
import { throttlePublicRead } from "@/server/public-read-limit";
export const runtime = "nodejs";
export async function GET(request: Request, context: { params: Promise<{ tenantId: string; fileId: string }> }) {
  let asked = "";
  try {
    const limited = await throttlePublicRead(request, "public-file");
    if (limited) return limited;
    const { tenantId, fileId } = await context.params;
    asked = fileId;
    return new Response(null, { status: 302, headers: { Location: await publicDownload(getDb(), getFileStorage(null), tenantId, fileId),
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    } });
  } catch (error) { return await pictureWasDeleted(getDb(), asked).catch(() => false) ? gonePicture() : errorResponse(error); }
}
