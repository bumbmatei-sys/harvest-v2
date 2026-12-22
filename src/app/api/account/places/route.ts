import { errorResponse, verifiedUser } from "@/server/http";
import { placeFor } from "@/server/map-places";

export async function GET(request: Request) {
  try {
    await verifiedUser(request);
    const query = new URL(request.url).searchParams;
    return Response.json({ place: placeFor({ city: query.get("city") ?? "", country: query.get("country") ?? "", locale: query.get("locale") ?? undefined }) },
      { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (error) { return errorResponse(error); }
}
