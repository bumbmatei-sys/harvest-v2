import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { knownIssues } from "@/server/help";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try { return Response.json(await knownIssues(getDb(), await verifiedUser(request)), { headers: noStore }); } catch (error) { return errorResponse(error); }
}
