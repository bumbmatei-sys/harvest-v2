import { preferenceTokenShape } from "@/lib/newsletter-preference";
import { newsletterPublicEnabled } from "@/server/newsletter";
import { newsletterPublicInfo, newsletterPublicPost } from "@/server/newsletter-public-route";
export const runtime = "nodejs";
// Opening the link changes nothing: with a token it goes to the confirm page, the token kept in the fragment (no server ever logs that).
export const GET = (request: Request) => {
  const token = new URL(request.url).searchParams.get("token");
  if (token && newsletterPublicEnabled() && preferenceTokenShape.test(token))
    return new Response(null, { status: 303, headers: { Location: `/newsletter/unsubscribe#token=${token}`, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
  if (token && newsletterPublicEnabled()) return new Response(null, { status: 303, headers: { Location: "/newsletter/unsubscribe", "Cache-Control": "private, no-store" } });
  return newsletterPublicInfo("unsubscribe");
};
export const POST = (request: Request) => newsletterPublicPost(request, "unsubscribe");
