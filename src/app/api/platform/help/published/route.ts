import { errorResponse } from "@/server/http";
import { requireStaff } from "@/server/platform/require-staff";
import { readBoundedJson } from "@/server/request-json";
import { staffPublish, staffPublished } from "@/server/help-staff";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const gate = await requireStaff(request, "answer");
    return Response.json(await gate.run(async () => staffPublished(gate.db, gate.user)), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
/** Known issues and What's new: Admin and Owner. */
export async function PUT(request: Request) {
  try {
    const gate = await requireStaff(request, "publish");
    return Response.json(await gate.run(async () => staffPublish(gate.db, gate.user, await readBoundedJson(request, 32 * 1024))), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
