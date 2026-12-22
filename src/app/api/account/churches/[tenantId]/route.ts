import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { errorResponse, verifiedUser } from "@/server/http";
import { churchPage } from "@/server/home-church";

export async function GET(request: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404 });
  try {
    const userId = await verifiedUser(request);
    return Response.json(await churchPage(getDb(), userId, (await params).tenantId), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
