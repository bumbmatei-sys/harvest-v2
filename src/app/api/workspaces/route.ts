import { z } from "zod";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { createWorkspace, listWorkspaces } from "@/server/workspaces";
import { closingForSwitcher } from "@/server/ministry-closing";
import { audiences } from "@/lib/audience";
import { goalIds } from "@/lib/first-run";
import { wishIntervals, wishPlans } from "@/lib/onboarding-store";
export const runtime = "nodejs";
/** The person's ministries; with `?closing=1`, the closing ones they own instead (the switcher lists them under the open ones). */
export async function GET(request: Request) {
  try {
    const userId = await verifiedUser(request);
    if (new URL(request.url).searchParams.get("closing") === "1") return Response.json(await closingForSwitcher(getDb(), userId), { headers: { "Cache-Control": "private, no-store" } });
    return Response.json(await listWorkspaces(getDb(), userId));
  }
  catch (error) { return errorResponse(error); }
}
export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request);
    // The ministry type is optional (17 Dec 2026): a plan does not set it, and a ministry can be created without one.
    const { name, audience, timeZone, goal, setup, wish, wishInterval } = z.object({ name: z.string().trim().min(1).max(100), audience: z.enum(audiences).nullable().optional(), timeZone: z.string().max(64).optional(), goal: z.enum(goalIds).nullable().optional(), setup: z.boolean().optional(), wish: z.enum(wishPlans).optional(), wishInterval: z.enum(wishIntervals).optional() }).strict().parse(await request.json());
    return Response.json(await createWorkspace(getDb(), userId, name, audience ?? null, timeZone, goal === undefined && !setup ? undefined : { goal: goal ?? null, setup, wish, wishInterval }), { status: 201 });
  } catch (error) { return errorResponse(error); }
}
