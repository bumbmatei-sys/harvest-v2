import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { meToo } from "@/server/help";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
type Context = { params: Promise<{ issueId: string }> };

async function set(request: Request, context: Context, on: boolean) {
  try {
    verifyOrigin(request);
    return Response.json(await meToo(getDb(), await verifiedUser(request), (await context.params).issueId, on), { headers: noStore });
  } catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request, context: Context) { return set(request, context, true); }
export async function DELETE(request: Request, context: Context) { return set(request, context, false); }
