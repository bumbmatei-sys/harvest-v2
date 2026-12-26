import { errorResponse } from "@/server/http";
import { requireStaff } from "@/server/platform/require-staff";
import { staffReports } from "@/server/help-staff";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const gate = await requireStaff(request, "answer");
    return Response.json(await gate.run(async () => staffReports(gate.db, gate.user, new URL(request.url).searchParams.get("state"))), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
