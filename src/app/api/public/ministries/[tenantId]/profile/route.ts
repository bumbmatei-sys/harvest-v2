import { getDb } from "@/db/client";
import { errorResponse } from "@/server/http";
import { publicMinistryProfile } from "@/server/ministry-profile";
import { throttlePublicRead } from "@/server/public-read-limit";

export async function GET(request: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  try {
    const limited = await throttlePublicRead(request, "ministry-profile");
    if (limited) return limited;
    const { tenantId } = await params;
    return Response.json(await publicMinistryProfile(getDb(), tenantId), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
