import { intakeClosed, openedAt, openedHeader, openingMark } from "./plan-intake";
import { getDb } from "../db/client";
import { handleProblem } from "../lib/link-in-bio";
import { bioMessagesKey, linkInBioEnabled } from "./link-in-bio-mode";
import { lookupPublicBio, issueBioProof, recordBioClick, submitBioMessage } from "./link-in-bio";
import { errorResponse, verifyVisitorOrigin } from "./http";
import { readBoundedJson } from "./request-json";
import { workerSettings } from "./worker-settings";
import { submitBioGivingReport } from "./ways-to-give";
import { z } from "zod";
import { bioVisitorKey } from "./link-in-bio-visitor";
import { publicReportsEnabled } from "./public-reports-mode";
import { publicVisitorKey } from "./public-read-limit";

export { bioVisitorKey } from "./link-in-bio-visitor";

const bodyLimit = 8 * 1024, reportLimit = 4 * 1024;
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } as const;
const unavailable = () => new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { ...headers, "Content-Type": "application/json" } });
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json", ...extra } });
class BodyTooLarge extends Error {}


type Context = { params: Promise<{ handle: string }> };
const clickInput = z.object({ block: z.string().regex(/^[a-z0-9]{8}$/) }).strict();

/** POST /@:handle/click. Aggregate only; always the same short answer so a beacon never blocks or reveals anything. */
export async function respondToBioClick(request: Request, context: Context) {
  try {
    if (!linkInBioEnabled() || workerSettings.getStore()) return unavailable();
    const { handle } = await context.params;
    if (handleProblem(handle)) return unavailable();
    let originError: unknown;
    try { verifyVisitorOrigin(request); } catch (error) { originError = error; }
    const visitor = bioVisitorKey(request);
    if (originError || !visitor) return unavailable();
    if (Number(request.headers.get("content-length")) > bodyLimit) return unavailable();
    const { block } = clickInput.parse(await readBoundedJson(request, bodyLimit, () => new BodyTooLarge()));
    const outcome = await recordBioClick(getDb(), handle, block, visitor);
    if (outcome === "limited") return json({ error: "rate_limited" }, 429, { "Retry-After": "60" });
    return outcome === "ok" ? new Response(null, { status: 204, headers }) : unavailable();
  } catch (error) {
    if (error instanceof BodyTooLarge || error instanceof z.ZodError || error instanceof SyntaxError) return unavailable();
    return errorResponse(error);
  }
}

/** GET /@:handle/message: a fresh ten-minute proof, only while the page is published with an enabled message block in a synthetic environment. */
export async function respondToBioProof(request: Request, context: Context) {
  try {
    const key = bioMessagesKey();
    if (!key || workerSettings.getStore()) return unavailable();
    const { handle } = await context.params;
    if (handleProblem(handle)) return unavailable();
    const view = await lookupPublicBio(getDb(), handle);
    if (!view?.tabs.some((t) => t.blocks.some((block) => block.type === "message"))) return unavailable();
    const mark = request.headers.get(openedHeader), opened = openedAt(key, "bio", handle, mark);
    if (await intakeClosed(getDb(), "bio", handle, opened)) return json({ error: "closed" }, 409);
    return json({ proof: issueBioProof(handle, key), opened: opened ? mark! : openingMark(key, "bio", handle) });
  } catch (error) { return errorResponse(error); }
}

/** POST /@:handle/message: same origin, JSON, 8 KiB, honeypot, proof and database rate limits. The reply never says whether anything exists beyond "unavailable". */
export async function respondToBioMessage(request: Request, context: Context) {
  try {
    const key = bioMessagesKey();
    if (!key || workerSettings.getStore()) return unavailable();
    const { handle } = await context.params;
    if (handleProblem(handle)) return unavailable();
    let originError: unknown;
    try { verifyVisitorOrigin(request); } catch (error) { originError = error; }
    const visitor = bioVisitorKey(request);
    if (originError || !visitor) return unavailable();
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return json({ error: "json_required" }, 415);
    if (Number(request.headers.get("content-length")) > bodyLimit) throw new BodyTooLarge();
    const input = await readBoundedJson(request, bodyLimit, () => new BodyTooLarge());
    if (await intakeClosed(getDb(), "bio", handle, openedAt(key, "bio", handle, request.headers.get(openedHeader)))) return json({ error: "closed" }, 409);
    switch (await submitBioMessage(getDb(), handle, input, key, visitor)) {
      case "ok": return json({ accepted: true });
      case "not_found": return unavailable();
      case "limited": return json({ error: "rate_limited" }, 429, { "Retry-After": "60" });
      case "conflict": return json({ error: "submission_conflict" }, 409);
      default: return json({ error: "invalid_submission" }, 400);
    }
  } catch (error) {
    if (error instanceof BodyTooLarge) return json({ error: "body_too_large" }, 413);
    return errorResponse(error);
  }
}

/** POST /@:handle/report: a visitor reports a public page. Same origin, JSON, 4 KiB, honeypot, database rate limits; no account needed. */
export async function respondToBioGivingReport(request: Request, context: Context) {
  try {
    if (!publicReportsEnabled() || !linkInBioEnabled()) return unavailable();
    const { handle } = await context.params;
    if (handleProblem(handle)) return unavailable();
    let originError: unknown;
    try { verifyVisitorOrigin(request); } catch (error) { originError = error; }
    const visitor = publicVisitorKey(request.headers);
    if (originError || !visitor) return unavailable();
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return json({ error: "json_required" }, 415);
    if (Number(request.headers.get("content-length")) > reportLimit) throw new BodyTooLarge();
    const input = await readBoundedJson(request, reportLimit, () => new BodyTooLarge());
    switch (await submitBioGivingReport(getDb(), handle, input, visitor)) {
      case "ok": return json({ accepted: true });
      case "limited": return json({ error: "rate_limited" }, 429, { "Retry-After": "60" });
      case "invalid": return json({ error: "invalid_submission" }, 400);
      default: return unavailable();
    }
  } catch (error) {
    if (error instanceof BodyTooLarge) return json({ error: "body_too_large" }, 413);
    return errorResponse(error);
  }
}
