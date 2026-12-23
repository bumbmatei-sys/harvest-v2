import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled, directoryChurch } from "@/server/church-directory";
import { errorResponse } from "@/server/http";
import { throttlePublicRead } from "@/server/public-read-limit";

export async function GET(request: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const limited = await throttlePublicRead(request, "church-directory");
    if (limited) return limited;
    return Response.json(await directoryChurch(getDb(), (await params).tenantId), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
