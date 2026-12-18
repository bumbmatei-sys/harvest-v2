import { getDb } from "@/db/client";
import { lookupPublicBio } from "@/server/link-in-bio";
import { eventsEnabled } from "@/server/events-mode";

// Events have no public slug column. Use the stable published block ID and never expose a private meeting link.
export async function GET(_request: Request, context: { params: Promise<{ handle: string; slug: string }> }) {
  const { handle, slug } = await context.params;
  const page = eventsEnabled() ? await lookupPublicBio(getDb(), handle) : null;
  const event = page?.tabs.flatMap(tab => tab.blocks).find(block => block.id === slug);
  if (event?.type !== "event") return new Response(null, { status: 404 });
  return new Response(null, { status: 302, headers: {
    Location: new URL(event.url).href, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  } });
}
