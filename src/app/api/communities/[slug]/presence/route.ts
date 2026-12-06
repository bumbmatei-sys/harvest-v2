import { communityRoute } from "@/server/community-route";
import { communityPresence } from "@/server/community-extras";
import { z } from "zod";

export const runtime = "nodejs";
type Params = { slug: string };
const heartbeat = z.strictObject({});
export const GET = communityRoute<Params>(({ db, user, params }) =>
  communityPresence(db, user, params.slug, false), { write: false });
export const POST = communityRoute<Params>(({ db, user, params, body }) => {
  heartbeat.parse(body === undefined ? {} : body);
  return communityPresence(db, user, params.slug, true);
}, { write: true, maxJsonBytes: 128 });
