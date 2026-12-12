import { dmRoute } from "@/server/community-dm";
import { sendSupport } from "@/server/community-support";

export const runtime = "nodejs";
type Params = { slug: string; conversationId: string };
export const POST = dmRoute<Params>(({ db, user, params, body }) =>
  sendSupport(db, user, params.slug, params.conversationId, body), true);
