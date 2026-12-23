import { appOrigin } from "@/lib/site-address";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { getProfile, updateProfile } from "@/server/profile";
import { readPersonalJson } from "@/server/request-json";
export async function GET(request: Request) {
  try {
    return Response.json(await getProfile(getDb(), await verifiedUser(request)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
export async function PATCH(request: Request) {
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request);
    const profile = await updateProfile(getDb(), userId, await readPersonalJson(request));
    const response = NextResponse.json(profile, { headers: { "Cache-Control": "private, no-store" } });
    if (profile.locale) response.cookies.set("locale", profile.locale, { path: "/", sameSite: "lax", secure: appOrigin().startsWith("https:"), maxAge: 60 * 60 * 24 * 365 });
    else response.cookies.delete("locale");
    return response;
  } catch (error) { return errorResponse(error); }
}
