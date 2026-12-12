import { limitMemberInvitation, memberInvitation } from "@/server/community-member-invites";
import { communityRoute } from "@/server/community-route";

export const runtime = "nodejs";
type Params = { slug: string };
const options = { write: true, maxJsonBytes: 1024 };

export const POST = communityRoute<Params>(async ({ db, user, params }) =>
  await limitMemberInvitation(db, user, "manage") ?? await memberInvitation(db, user, params.slug, "get"), options);
export const PUT = communityRoute<Params>(async ({ db, user, params }) =>
  await limitMemberInvitation(db, user, "manage") ?? await memberInvitation(db, user, params.slug, "reset"), options);
export const PATCH = communityRoute<Params>(async ({ db, user, params, body }) =>
  await limitMemberInvitation(db, user, "manage") ?? await memberInvitation(db, user, params.slug, "settings", body), options);
