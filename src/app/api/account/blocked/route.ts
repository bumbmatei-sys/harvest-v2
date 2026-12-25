import { getDb } from "@/db/client";
import { listBlockedPeople } from "@/server/account-blocked";
import { communitiesEnabled } from "@/server/communities-mode";
import { errorResponse, verifiedUser } from "@/server/http";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  if (!communitiesEnabled()) return new Response(null, { status: 404, headers });
  try {
    const user = await verifiedUser(request);
    return Response.json({ people: await listBlockedPeople(getDb(), user) }, { headers });
  } catch (error) {
    const response = errorResponse(error);
    response.headers.set("Cache-Control", headers["Cache-Control"]);
    return response;
  }
}
