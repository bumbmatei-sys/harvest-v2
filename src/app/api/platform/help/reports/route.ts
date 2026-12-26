import { errorResponse } from "@/server/http";
import { requireStaff } from "@/server/platform/require-staff";
import { staffReports } from "@/server/help-staff";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const { db, user } = await requireStaff(request, "answer");
    return Response.json(await staffReports(db, user, new URL(request.url).searchParams.get("state")), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
