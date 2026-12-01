import { conversationOptions, conversationRoute } from "@/server/ai/conversation-route";
import { submitConversationMessage } from "@/server/ai/conversations";

type Params = { tenantId: string; conversationId: string };

export const POST = conversationRoute<Params>(({ db, actor, params, body }) =>
  submitConversationMessage(db, actor, params.tenantId, params.conversationId, body), "POST");

export const OPTIONS = conversationOptions("OPTIONS, POST");
