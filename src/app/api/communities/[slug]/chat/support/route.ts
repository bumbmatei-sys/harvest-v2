import { dmRoute } from "@/server/community-dm";
import { changeSupport, listSupport, openSupport } from "@/server/community-support";

export const runtime = "nodejs";
type Params = { slug: string };
export const GET = dmRoute<Params>(({ db, user, params, request }) =>
  listSupport(db, user, params.slug, new URL(request.url).searchParams), false);
export const POST = dmRoute<Params>(({ db, user, params }) => openSupport(db, user, params.slug), true);
export const PATCH = dmRoute<Params>(({ db, user, params, body }) => changeSupport(db, user, params.slug, body), true);
