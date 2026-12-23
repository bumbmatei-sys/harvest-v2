import { appOrigin } from "@/lib/site-address";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { getAccountProfile, updateAccountProfile } from "@/server/account-profile";
import { readPersonalJson } from "@/server/request-json";

const noStore = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  try { return Response.json(await getAccountProfile(getDb(), await verifiedUser(request)), { headers: noStore }); }
  catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request) {
  try {
    verifyOrigin(request);
    const profile = await updateAccountProfile(getDb(), await verifiedUser(request), await readPersonalJson(request));
    const response = NextResponse.json(profile, { headers: noStore });
    if (profile.locale) response.cookies.set("locale", profile.locale, { path: "/", sameSite: "lax", secure: appOrigin().startsWith("https:"), maxAge: 60 * 60 * 24 * 365 });
    else response.cookies.delete("locale");
    return response;
  } catch (error) { return errorResponse(error); }
}
