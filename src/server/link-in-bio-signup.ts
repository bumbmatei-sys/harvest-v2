import { getDb } from "../db/client";
import { handleProblem } from "../lib/link-in-bio";
import { respondToCrmForm } from "./crm-form-http";
import { errorResponse, verifyVisitorOrigin } from "./http";
import { lookupPublicBio } from "./link-in-bio";
import { linkInBioEnabled } from "./link-in-bio-mode";

type Context = { params: Promise<{ handle: string; slug: string }> };
const unavailable = () => Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

/**
 * The newsletter sign-up of a public page, under `/@handle` so it also works on the website address: the same sign-up as `/api/f/{slug}`, and only for
 * a sign-up that the published page shows.
 */
export async function respondToBioSignup(request: Request, context: Context, submit: boolean) {
  try {
    const { handle, slug } = await context.params;
    if (!linkInBioEnabled() || handleProblem(handle)) return unavailable();
    const view = await lookupPublicBio(getDb(), handle);
    if (!view?.tabs.some((tab) => tab.blocks.some((block) => block.type === "newsletter" && block.slug === slug))) return unavailable();
    return respondToCrmForm(request, { params: Promise.resolve({ slug }) }, submit, verifyVisitorOrigin);
  } catch (error) { return errorResponse(error); }
}
