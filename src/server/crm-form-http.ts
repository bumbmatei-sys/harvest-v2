import { getDb } from "../db/client";
import { message } from "../i18n/messages";
import { crmFormMinistry } from "./crm-form-ministry";
import { syntheticCrmFormsKey } from "./crm-form-mode";
import { crmFormManifest, resolveCrmForm, resolveCrmFormMedia, submitCrmForm, type CrmFormCharge } from "./crm-form-submission";
import { crmFormVisitorKey } from "./crm-form-visitor";
import { errorResponse, verifyOrigin } from "./http";
import { readBoundedJson } from "./request-json";
import { intakeClosed, openedAt, openedHeader, openingMark } from "./plan-intake";
import { newsletterFormCountsClicks } from "./newsletter-clicks";
import { signupTexts } from "../lib/newsletter-signup";
import { openPrivateFile } from "./storage";
import { workerSettings } from "./worker-settings";

export type CrmFormContext = { params: Promise<{ slug: string }> };
export type CrmFormMediaContext = { params: Promise<{ slug: string; kind: string }> };
const bodyLimit = 32 * 1024;
const unavailable = () => Response.json({ error: message("CrmForms.errors.notFound") }, { status: 404 });

class BodyTooLarge extends Error {}

export async function respondToCrmFormMedia(_request: Request, context: CrmFormMediaContext) {
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
  if (workerSettings.getStore() || !syntheticCrmFormsKey()) return new Response(null, { status: 404, headers });
  const { slug, kind } = await context.params;
  if (!/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(slug) || (kind !== "cover" && kind !== "logo")) return new Response(null, { status: 404, headers });
  const media = await resolveCrmFormMedia(getDb(), slug, kind);
  if (!media) return new Response(null, { status: 404, headers });
  const body = await openPrivateFile(media.key);
  if (!body) return new Response(null, { status: 404, headers });
  return new Response(body, { headers: { ...headers, "Content-Type": media.mime, "Content-Length": String(media.size), "Content-Disposition": "inline" } });
}

export async function respondToCrmForm(request: Request, context: CrmFormContext, submit: boolean, checkOrigin: (request: Request) => void = verifyOrigin) {
  const result = await handleCrmForm(request, context, submit, checkOrigin);
  result.headers.set("Cache-Control", "no-store");
  result.headers.set("Referrer-Policy", "no-referrer");
  result.headers.set("X-Content-Type-Options", "nosniff");
  return result;
}

async function handleCrmForm(request: Request, context: CrmFormContext, submit: boolean, checkOrigin: (request: Request) => void) {
  if (workerSettings.getStore()) return unavailable();
  const key = syntheticCrmFormsKey();
  if (!key) return unavailable();
  try {
    const { slug } = await context.params;
    if (!/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(slug)) return unavailable();
    let originError: unknown;
    if (submit) {
      try { checkOrigin(request); } catch (error) { originError = error; }
    }
    const db = getDb();
    // Every missing, retired or disabled form returns exactly the same response,
    // including POSTs that arrive with invalid origins or bodies.
    const visitor = crmFormVisitorKey(request, key);
    if (!visitor) return Response.json({ error: "unavailable" }, { status: 503 });
    const charge: CrmFormCharge = originError ? { mode: "peek" } : { mode: submit ? "submit" : "proof", visitor };
    const form = await resolveCrmForm(db, slug, charge);
    if (!form) return unavailable();
    if (originError) throw originError;
    if ("limited" in form) {
      return Response.json({ error: "rate_limited" }, { status: 429, headers: { "Retry-After": "60" } });
    }
    // Free plan (0404): said before anyone types, and to an answer sent afterwards, which is not kept.
    // A page shown while it was open carries a signed mark and may still send for two hours.
    const mark = request.headers.get(openedHeader), opened = openedAt(key, "form", slug, mark);
    if (await intakeClosed(db, "form", slug, opened)) return Response.json({ error: "closed" }, { status: 404 });
    if (!submit) {
      const manifest = { ...crmFormManifest(form, slug, key), ministry: await crmFormMinistry(db, slug), opened: opened ? mark! : openingMark(key, "form", slug) };
      if (!manifest.newsletter) return Response.json(manifest);
      // A newsletter sign-up page shows the wording that applies now: newsletter-consent-v2, which adds the clicks line to the consent statement,
      // while the ministry counts link clicks, and the form's frozen wording otherwise. The submission must name the wording it showed.
      const clicksCounted = await newsletterFormCountsClicks(db, slug);
      const newsletter = signupTexts(manifest.newsletter, clicksCounted);
      const blocks = manifest.blocks.map((block) => block.type === "consent" ? { ...block, label: newsletter.consentText, text: `${newsletter.consentText} ${newsletter.fixedNotice}` } : block);
      return Response.json({ ...manifest, blocks, newsletter, clicksCounted });
    }
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return Response.json({ error: "json_required" }, { status: 415 });
    }
    if (Number(request.headers.get("content-length")) > bodyLimit) throw new BodyTooLarge();
    const input = await readBoundedJson(request, bodyLimit, () => new BodyTooLarge());
    const outcome = await submitCrmForm(db, form, slug, input, key);
    switch (outcome) {
      case "ok": return Response.json({ accepted: true });
      case "not_found": return unavailable();
      case "conflict": return Response.json({ error: "submission_conflict" }, { status: 409 });
      case "invalid": case "spam": return Response.json({ error: "invalid_submission" }, { status: 400 });
      default: throw new Error("UNKNOWN_FORM_SUBMISSION_OUTCOME");
    }
  } catch (error) {
    if (error instanceof BodyTooLarge) return Response.json({ error: "body_too_large" }, { status: 413 });
    return errorResponse(error);
  }
}
