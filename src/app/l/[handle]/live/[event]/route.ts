import { getDb } from "@/db/client";
import { bioPath } from "@/lib/link-in-bio";
import { appLink } from "@/lib/site-address";
import { joinedCommunities } from "@/server/community-joining";
import { publicBioStream } from "@/server/link-in-bio";
import { optionalSession } from "@/server/page-session";

export const dynamic = "force-dynamic";
const to = (path: string) => new Response(null, { status: 302, headers: { Location: path, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });

/**
 * Where a page's livestream card goes: a signed-in member of its community to the stream, everyone else to the community's public page (watching
 * stays for members). A stream the page no longer shows goes back to the page.
 */
export async function GET(request: Request, context: { params: Promise<{ handle: string; event: string }> }) {
  const { handle, event } = await context.params, db = getDb();
  // On the website address nobody is signed in: the app's address answers, where a member is known.
  if (request.headers.get("x-harvest-website") === "1") return to(appLink(`${bioPath(handle)}/live/${encodeURIComponent(event)}`));
  const stream = await publicBioStream(db, handle);
  if (!stream || stream.id !== event) return to(bioPath(handle));
  const session = await optionalSession().catch(() => null);
  const member = session ? (await joinedCommunities(db, session.user.id)).some((joined) => joined.slug === stream.community) : false;
  return to(member ? `/communities/${stream.community}/live?event=${stream.id}` : `/communities/${stream.community}`);
}
