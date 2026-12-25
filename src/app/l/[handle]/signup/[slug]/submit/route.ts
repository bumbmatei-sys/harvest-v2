import { respondToBioSignup } from "@/server/link-in-bio-signup";

export const runtime = "nodejs";
export const POST = (request: Request, context: { params: Promise<{ handle: string; slug: string }> }) => respondToBioSignup(request, context, true);
