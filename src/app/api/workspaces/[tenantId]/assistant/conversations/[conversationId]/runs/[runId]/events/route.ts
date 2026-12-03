import { conversationOptions, conversationRoute } from "@/server/ai/conversation-route";
import { streamRun } from "@/server/ai/runs";

type Params = { tenantId: string; conversationId: string; runId: string };

/** Replays a run's events after `?after=<sequence>` and follows new ones: the reload and reconnect path. */
export const GET = conversationRoute<Params>(({ db, actor, params, request }) =>
  streamRun(db, actor, params.tenantId, params, Object.fromEntries(new URL(request.url).searchParams), request.signal), "GET");

export const OPTIONS = conversationOptions("GET, OPTIONS");
