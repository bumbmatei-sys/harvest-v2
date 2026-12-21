import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { listChurches, setChurchFollow } from "@/server/personal-churches";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  try {
    const user = await verifiedUser(request);
    const query = new URL(request.url).searchParams;
    return Response.json(await listChurches(getDb(), user, { name: query.get("name"), cityRegion: query.get("cityRegion") }), { headers });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await setChurchFollow(getDb(), user, await request.json()), { headers });
  } catch (error) { return errorResponse(error); }
}
