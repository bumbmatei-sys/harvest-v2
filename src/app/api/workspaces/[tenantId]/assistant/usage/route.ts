import { conversationOptions, conversationRoute } from "@/server/ai/conversation-route";
import { readAssistantUsage } from "@/server/ai/usage";

type Params = { tenantId: string };

export const GET = conversationRoute<Params>(({ db, actor, params }) => readAssistantUsage(db, actor, params.tenantId), "GET");

export const OPTIONS = conversationOptions("GET, OPTIONS");
