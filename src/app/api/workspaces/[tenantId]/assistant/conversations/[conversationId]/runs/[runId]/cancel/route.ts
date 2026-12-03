import { conversationOptions, conversationRoute } from "@/server/ai/conversation-route";
import { cancelRun } from "@/server/ai/runs";

type Params = { tenantId: string; conversationId: string; runId: string };

export const POST = conversationRoute<Params>(({ db, actor, params }) => cancelRun(db, actor, params.tenantId, params), "POST", { body: false });

export const OPTIONS = conversationOptions("OPTIONS, POST");
