import { conversationOptions, conversationRoute } from "@/server/ai/conversation-route";
import { createConversation, listConversations } from "@/server/ai/conversations";
import { searchParamsRecord } from "@/server/http";

type Params = { tenantId: string };

export const GET = conversationRoute<Params>(({ db, actor, params, request }) =>
  listConversations(db, actor, params.tenantId, searchParamsRecord(request.url)), "GET");
export const POST = conversationRoute<Params>(({ db, actor, params, body }) =>
  createConversation(db, actor, params.tenantId, body), "POST");

export const OPTIONS = conversationOptions("GET, HEAD, OPTIONS, POST");
