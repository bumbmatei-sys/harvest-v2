import { communityRoute } from "@/server/community-route";
import { publicAnswers, rsvpPublicEvent } from "@/server/public-events";

export const runtime = "nodejs";
type Params = { handle: string; slug: string };
// A signed-in visitor's RSVP to a listed public event: same origin, JSON, 1 KiB, and the existing event rules decide who may answer.
export const PUT = communityRoute<Params>(({ db, user, params, body }) => rsvpPublicEvent(db, user, params.handle, params.slug, body), { write: true, maxJsonBytes: 1024 });

// The visitor's own answers to the dates of a repeating event, and nobody else's.
export const GET = communityRoute<Params>(({ db, user, params }) => publicAnswers(db, user, params.handle, params.slug), { write: false });

// Canonical clients submit POST. Keep PUT for existing callers.
export const POST = PUT;
