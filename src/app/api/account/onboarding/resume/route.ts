import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { clearResume, saveResume } from "@/server/onboarding-resume";
import { readPersonalJson } from "@/server/request-json";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
/** The unfinished onboarding answers of the signed-in person (0336): kept as they go, removed by "Not now". */
export async function PUT(request: Request) {
  try {
    verifyOrigin(request);
    return NextResponse.json(await saveResume(getDb(), await verifiedUser(request), await readPersonalJson(request)), { headers });
  } catch (error) { return errorResponse(error); }
}
export async function DELETE(request: Request) {
  try {
    verifyOrigin(request);
    await clearResume(getDb(), await verifiedUser(request));
    return NextResponse.json({ cleared: true }, { headers });
  } catch (error) { return errorResponse(error); }
}
