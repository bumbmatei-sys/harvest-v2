import { getDb } from "@/db/client";
import { blogEnabled } from "@/server/blog-mode";
import { publicBlogMinistryPicture } from "@/server/blog";
import { throttlePublicRead } from "@/server/public-read-limit";
import { getFileStorage } from "@/server/storage";

export const runtime = "nodejs";
const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

/** The logo beside a public article: a short redirect to a signed address, only for a logo Settings shows to everyone. */
export async function GET(request: Request, context: { params: Promise<{ handle: string }> }) {
  if (!blogEnabled()) return notFound();
  const limited = await throttlePublicRead(request, "blog");
  if (limited) return limited;
  const { handle } = await context.params;
  try {
    const file = await publicBlogMinistryPicture(getDb(), handle);
    if (!file) return notFound();
    const url = await getFileStorage(null).presignDownload(file.key, file.name, { inlineImage: file.mime as "image/jpeg" | "image/png" | "image/webp" });
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
  } catch { return notFound(); }
}
