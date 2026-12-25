import { respondToBioSignup } from "@/server/link-in-bio-signup";

export const runtime = "nodejs";
export const GET = (request: Request, context: { params: Promise<{ handle: string; slug: string }> }) => respondToBioSignup(request, context, false);
