import { exportRefusal } from "@/server/export-limit";
import { errorResponse, verifiedUser } from "@/server/http";

export const runtime = "nodejs";
/** Whether this account may download another data file now: nothing to answer with, or the same refusal the download would give. */
export async function GET(request: Request) {
  try {
    return await exportRefusal(await verifiedUser(request)) ?? new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
