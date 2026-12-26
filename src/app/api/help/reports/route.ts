import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { readBoundedJson } from "@/server/request-json";
import { myReports, sendReport } from "@/server/help";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try { return Response.json(await myReports(getDb(), await verifiedUser(request)), { headers: noStore }); } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return Response.json(await sendReport(getDb(), user, await readBoundedJson(request, 32 * 1024)), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
