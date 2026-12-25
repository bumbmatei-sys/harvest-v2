import { communityRoute } from "@/server/community-route";
import { publicEventLink } from "@/server/public-events";

export const runtime = "nodejs";
// A signed-in visitor's own join link for a listed online event, only while they are Going. The event's ids never leave the server.
export const GET = communityRoute<{ handle: string; slug: string }>(async ({ db, user, params }) => ({ link: await publicEventLink(db, user, params.handle, params.slug) }), { write: false });
