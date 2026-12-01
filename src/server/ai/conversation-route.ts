import "server-only";

import { getDb, type Database } from "../../db/client";
import { message } from "../../i18n/messages";
import { errorResponse, verifiedUser, verifyOrigin } from "../http";
import { AccessError } from "../permissions";
import { assistantFeatures } from "./config";

const headers = { "Cache-Control": "private, no-store" };
const maxJsonBytes = 64 * 1024;

async function readJson(request: Request): Promise<unknown> {
  const invalid = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  if (!request.body || request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    throw invalid();
  }
  const input = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  let ended = false;
  try {
    for (;;) {
      const chunk = await input.read();
      if (chunk.done) {
        ended = true;
        return JSON.parse(text + decoder.decode());
      }
      size += chunk.value.byteLength;
      if (size > maxJsonBytes) throw new AccessError(413, message("Errors.checkTheSuppliedDetails"));
      text += decoder.decode(chunk.value, { stream: true });
    }
  } catch (error) {
    if (error instanceof AccessError) throw error;
    throw invalid();
  } finally {
    if (!ended) void input.cancel().catch(() => undefined);
    input.releaseLock();
  }
}

export function conversationRoute<P>(run: (args: {
  db: Database; actor: string; params: P; request: Request; body: unknown;
}) => Promise<unknown>, method: "GET" | "POST" | "PATCH" | "DELETE") {
  return async (request: Request, context: { params: Promise<P> }) => {
    if (!assistantFeatures().assistant) return new Response(null, { status: 404, headers });
    try {
      if (method !== "GET") verifyOrigin(request);
      const actor = await verifiedUser(request);
      const params = await context.params;
      const body = method === "POST" || method === "PATCH" ? await readJson(request) : undefined;
      const result = await run({ db: getDb(), actor, params, request, body });
      return Response.json(result, { headers });
    } catch (error) {
      // The shared response mapper emits generic reasons and never logs database bindings or request bodies.
      const response = errorResponse(error);
      response.headers.set("Cache-Control", headers["Cache-Control"]);
      return response;
    }
  };
}
