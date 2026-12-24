import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { serviceForVolunteer } from "@/server/serving";

// A shared service's order, for someone on its team (`?ministry=`).
export async function GET(request: Request, { params }: { params: Promise<{ serviceId: string }> }) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request);
    const ministry = new URL(request.url).searchParams.get("ministry") ?? "";
    return Response.json(await serviceForVolunteer(getDb(), user, ministry, (await params).serviceId), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
