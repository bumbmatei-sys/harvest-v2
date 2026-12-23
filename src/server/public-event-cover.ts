import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { handleProblem } from "../lib/link-in-bio";
import { hasHiddenData } from "../lib/public-picture";
import { eventsEnabled } from "./events";
import type { StorageAdapter } from "./storage/adapter";

/** The cover of a public event (0334): what may be seen is decided in the database; here the picture is checked and handed over under our own address. */
type Cover = { key: string; name: string; mime: "image/jpeg" | "image/png" | "image/webp" };

async function publicCover(db: Database, handle: string, slug: string, env: Record<string, string | undefined> = process.env): Promise<Cover | null> {
  if (!eventsEnabled(env) || handleProblem(handle) !== null || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) return null;
  const { rows: [row] } = await db.execute<{ cover: Cover | null }>(sql`select public.event_public_cover(${handle}, ${slug}) as cover`);
  return row?.cover ?? null;
}
export const hasPublicEventCover = async (db: Database, handle: string, slug: string) => !!await publicCover(db, handle, slug);

// Every "no" is the same, and nothing is kept, so withdrawing an event takes its picture away at once.
const nothing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function publicEventCoverResponse(db: Database, handle: string, slug: string, storage: () => Pick<StorageAdapter, "presignDownload">): Promise<Response> {
  try {
    const file = await publicCover(db, handle, slug);
    if (!file) return nothing();
    const stored = await fetch(await storage().presignDownload(file.key, file.name, { inlineImage: file.mime }), { cache: "no-store" });
    if (!stored.ok) return nothing();
    const bytes = new Uint8Array(await stored.arrayBuffer());
    // Uploads are re-encoded on the device; a picture that still says where or when it was taken is not shown to the public.
    if (bytes.length > 10 * 1024 * 1024 || hasHiddenData(bytes)) return nothing();
    return new Response(bytes, { headers: { "Content-Type": file.mime, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" } });
  } catch {
    return nothing();
  }
}
