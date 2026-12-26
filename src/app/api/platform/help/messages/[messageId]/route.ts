import { errorResponse } from "@/server/http";
import { requireStaff } from "@/server/platform/require-staff";
import { staffRemove } from "@/server/help-staff";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };

export async function DELETE(request: Request, context: { params: Promise<{ messageId: string }> }) {
  try {
    const { db, user } = await requireStaff(request, "answer");
    return Response.json(await staffRemove(db, user, "message", (await context.params).messageId), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
