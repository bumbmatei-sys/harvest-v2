import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled, reportChurchListing } from "@/server/church-directory";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { readBoundedJson } from "@/server/request-json";

export async function POST(request: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  if (!churchDirectoryListingEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request);
    return Response.json(await reportChurchListing(getDb(), userId, (await params).tenantId, await readBoundedJson(request, 4_096)),
      { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
