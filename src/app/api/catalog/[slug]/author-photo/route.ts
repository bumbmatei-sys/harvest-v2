import { getDb } from "@/db/client";
import { publicAuthorPhoto } from "@/server/authors";
import { optionalSession } from "@/server/page-session";
import { throttlePublicRead } from "@/server/public-read-limit";

export const runtime = "nodejs";
/** The chosen author's photo on a course or product page. No author, not shown, no photo and unavailable all answer the same 404. */
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const gone = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  const limited = await throttlePublicRead(request, "ministry-picture");
  if (limited) return limited;
  const { slug } = await context.params;
  try {
    const session = await optionalSession();
    const photo = await publicAuthorPhoto(getDb(), slug, session?.user.id);
    if (!photo) return gone();
    return new Response(new Uint8Array(photo.bytes), { headers: { "Content-Type": photo.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch { return gone(); }
}
