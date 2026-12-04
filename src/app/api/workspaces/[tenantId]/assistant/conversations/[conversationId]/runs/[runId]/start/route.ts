import { after } from "next/server";
import { conversationOptions, conversationRoute } from "@/server/ai/conversation-route";
import { startRun, streamRun } from "@/server/ai/runs";

type Params = { tenantId: string; conversationId: string; runId: string };

/** Starts a queued run (once) and streams its events. Starting again only replays. */
export const POST = conversationRoute<Params>(async ({ db, actor, params, request }) => {
  const { driver } = await startRun(db, actor, params.tenantId, params);
  if (driver) {
    // The run keeps writing after the response ends or the connection drops; the platform must keep the work alive.
    try { after(driver); } catch { void driver; }
  }
  return streamRun(db, actor, params.tenantId, params, {}, request.signal);
}, "POST", { body: false });

export const OPTIONS = conversationOptions("OPTIONS, POST");
