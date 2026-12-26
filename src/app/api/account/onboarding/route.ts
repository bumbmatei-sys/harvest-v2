import { appOrigin } from "@/lib/site-address";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { saveOnboarding, skipOnboarding } from "@/server/account-profile";
import { readPersonalJson } from "@/server/request-json";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("skip") }).strict(),
  z.object({ action: z.literal("save"), name: z.string(), locale: z.string().nullable().optional(), cityRegion: z.string().nullable() }).strict(),
]);
export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request), input = body.parse(await readPersonalJson(request));
    const profile = input.action === "skip"
      ? await skipOnboarding(getDb(), userId)
      : await saveOnboarding(getDb(), userId, { name: input.name, locale: input.locale, cityRegion: input.cityRegion });
    const response = NextResponse.json(profile, { headers: { "Cache-Control": "private, no-store" } });
    if (input.action === "save") {
      // Onboarding no longer asks for a language; one chosen in Settings stays.
      if (profile.locale) response.cookies.set("locale", profile.locale, { path: "/", sameSite: "lax", secure: appOrigin().startsWith("https:"), maxAge: 60 * 60 * 24 * 365 });
      else response.cookies.delete("locale");
    }
    return response;
  } catch (error) { return errorResponse(error); }
}
