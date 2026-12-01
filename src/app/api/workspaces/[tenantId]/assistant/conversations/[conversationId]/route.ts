import { conversationOptions, conversationRoute } from "@/server/ai/conversation-route";
import { deleteConversation, getConversation, renameConversation } from "@/server/ai/conversations";
import { searchParamsRecord } from "@/server/http";

type Params = { tenantId: string; conversationId: string };

export const GET = conversationRoute<Params>(({ db, actor, params, request }) =>
  getConversation(db, actor, params.tenantId, params.conversationId, searchParamsRecord(request.url)), "GET");
export const PATCH = conversationRoute<Params>(({ db, actor, params, body }) =>
  renameConversation(db, actor, params.tenantId, params.conversationId, body), "PATCH");
export const DELETE = conversationRoute<Params>(({ db, actor, params }) =>
  deleteConversation(db, actor, params.tenantId, params.conversationId), "DELETE");

export const OPTIONS = conversationOptions("DELETE, GET, HEAD, OPTIONS, PATCH");
