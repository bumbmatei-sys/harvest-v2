import { getDb } from "@/db/client";
import { errorResponse } from "@/server/http";
import { ministryProfileImage } from "@/server/ministry-profile";
import { getFileStorage } from "@/server/storage";
import { throttlePublicRead } from "@/server/public-read-limit";

type Context = { params: Promise<{ tenantId: string; field: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    const limited = await throttlePublicRead(request, "ministry-picture");
    if (limited) return limited;
    const { tenantId, field } = await params;
    const target = await ministryProfileImage(getDb(), getFileStorage, tenantId, field);
    return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "private, max-age=45", "Referrer-Policy": "no-referrer" } });
  } catch (error) { return errorResponse(error); }
}
